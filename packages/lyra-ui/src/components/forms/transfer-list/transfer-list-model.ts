import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { clamp, finiteCount, finiteNumber } from '../../../internal/numbers.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';

/** One item presented in either the available or selected pane of `<lr-transfer-list>`. */
export interface LyraTransferItem {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly group?: string;
  readonly disabled?: boolean;
}

/** Direction of a shuttle transfer between panes. */
export type LyraTransferDirection = 'to-selected' | 'to-available';

/** Event detail emitted by `lr-input` and `lr-change`. */
export interface LyraTransferValueDetail {
  readonly value: readonly string[];
}

/** Event detail emitted by `lr-transfer`. */
export interface LyraTransferEventDetail {
  readonly direction: LyraTransferDirection;
  readonly moved: readonly string[];
  readonly value: readonly string[];
}

/** Pane identifier for dual-pane state and rendering. */
export type TransferPaneId = 'available' | 'selected';

/** Pane item count above which fixed-height windowed virtualization activates. */
const VIRTUALIZATION_THRESHOLD = 100;
/** Fixed row height (px) used when windowed virtualization is active. */
export const VIRTUAL_ROW_HEIGHT = 40;
/** Fallback list viewport height (px) used before layout measurement or in SSR. */
export const DEFAULT_VIEWPORT_HEIGHT = 288;
/** Rows rendered above and below the visible viewport when virtualized. */
const VIRTUAL_OVERSCAN = 4;

/** Maximum catalog items retained from a single `items` assignment. */
const TRANSFER_LIST_MAX_ITEMS = 10_000;
/** Maximum source positions inspected so sparse arrays like `Array(1e7)` stay bounded. */
const TRANSFER_LIST_MAX_INSPECTED = 20_000;
/** Maximum selected values retained from a single `value` assignment. */
export const TRANSFER_LIST_MAX_VALUES = 10_000;

const EMPTY_TRANSFER_ITEMS: readonly LyraTransferItem[] = Object.freeze([]);
export const EMPTY_TRANSFER_VALUES: readonly string[] = Object.freeze([]);

/** Normalized internal item with frozen public snapshot. */
export interface NormalizedTransferItem {
  readonly value: string;
  readonly label: string;
  readonly description: string;
  readonly group: string;
  readonly disabled: boolean;
  readonly index: number;
  readonly snapshot: LyraTransferItem;
}

/** Normalized catalog index of caller-supplied items. */
export interface TransferCatalog {
  readonly items: readonly NormalizedTransferItem[];
  readonly publicItems: readonly LyraTransferItem[];
  readonly byValue: ReadonlyMap<string, NormalizedTransferItem>;
  readonly truncated: boolean;
  /** Entries were left out because of the input limits, not because they were invalid. */
  readonly limitReached: boolean;
}

export const EMPTY_TRANSFER_CATALOG: TransferCatalog = Object.freeze({
  items: Object.freeze([]),
  publicItems: EMPTY_TRANSFER_ITEMS,
  byValue: new Map<string, NormalizedTransferItem>(),
  truncated: false,
  limitReached: false,
});

/** Windowed slice geometry for a pane list. */
export interface TransferWindowRange {
  readonly virtualized: boolean;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly topSpacerPx: number;
  readonly bottomSpacerPx: number;
  readonly totalHeightPx: number;
}

/** Tri-state summary for a pane's select-all checkbox. */
export interface SelectAllState {
  readonly checked: boolean;
  readonly indeterminate: boolean;
  readonly enabledCount: number;
  readonly checkedCount: number;
}

function readOptionalString(record: object, key: string): string {
  const raw = readOwnDataValue(record, key);
  return typeof raw === 'string' ? raw : '';
}

function readOptionalBoolean(record: object, key: string): boolean {
  const raw = readOwnDataValue(record, key);
  return typeof raw === 'boolean' ? raw : false;
}

/**
 * Safely copies and indexes caller-supplied transfer items without invoking accessors or hanging on
 * sparse arrays (`Array(1e7)`), revoked Proxies, throwing getters, cyclic objects, or `__proto__`.
 */
export function normalizeTransferItems(input: unknown): TransferCatalog {
  if (!isRuntimeArray(input)) {
    return input == null
      ? EMPTY_TRANSFER_CATALOG
      : Object.freeze({ ...EMPTY_TRANSFER_CATALOG, truncated: true });
  }

  const length = readOwnArrayLength(input);
  if (!length) return EMPTY_TRANSFER_CATALOG;

  const items: NormalizedTransferItem[] = [];
  const publicItems: LyraTransferItem[] = [];
  const byValue = new Map<string, NormalizedTransferItem>();
  let inspected = 0;
  let truncated = false;
  let limitReached = false;

  for (let pos = 0; pos < length; pos += 1) {
    if (items.length >= TRANSFER_LIST_MAX_ITEMS || inspected >= TRANSFER_LIST_MAX_INSPECTED) {
      truncated = limitReached = true;
      break;
    }
    inspected += 1;
    const descriptor = getOwnDataDescriptor(input, String(pos));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      truncated = true;
      continue;
    }
    const raw = descriptor.value;
    if (!isSafeNonArrayObject(raw)) {
      truncated = true;
      continue;
    }
    const value = readOptionalString(raw, 'value');
    const label = readOptionalString(raw, 'label');
    if (value.length === 0 || label.length === 0) {
      truncated = true;
      continue;
    }
    if (byValue.has(value)) continue;

    const description = readOptionalString(raw, 'description');
    const group = readOptionalString(raw, 'group');
    const disabled = readOptionalBoolean(raw, 'disabled');

    const snapshot: LyraTransferItem = Object.freeze({
      value,
      label,
      ...(description.length > 0 ? { description } : {}),
      ...(group.length > 0 ? { group } : {}),
      ...(disabled ? { disabled: true } : {}),
    });

    const normalized: NormalizedTransferItem = Object.freeze({
      value,
      label,
      description,
      group,
      disabled,
      index: items.length,
      snapshot,
    });
    items.push(normalized);
    publicItems.push(snapshot);
    byValue.set(value, normalized);
  }

  if (items.length === 0) {
    return Object.freeze({ ...EMPTY_TRANSFER_CATALOG, truncated: true });
  }

  return Object.freeze({
    items: Object.freeze(items),
    publicItems: Object.freeze(publicItems),
    byValue,
    truncated,
    limitReached,
  });
}

/**
 * Safely copies and deduplicates a caller-supplied selected-values array without invoking getters
 * or hanging on sparse arrays / revoked Proxies.
 */
export function normalizeTransferValues(input: unknown): readonly string[] {
  if (!isRuntimeArray(input)) return EMPTY_TRANSFER_VALUES;
  const length = readOwnArrayLength(input);
  if (!length) return EMPTY_TRANSFER_VALUES;

  const result: string[] = [];
  const seen = new Set<string>();
  let inspected = 0;

  for (let pos = 0; pos < length; pos += 1) {
    if (result.length >= TRANSFER_LIST_MAX_VALUES || inspected >= TRANSFER_LIST_MAX_INSPECTED) break;
    inspected += 1;
    const descriptor = getOwnDataDescriptor(input, String(pos));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const raw = descriptor.value;
    if (typeof raw !== 'string' || raw.length === 0 || seen.has(raw)) continue;
    seen.add(raw);
    result.push(raw);
  }

  return result.length === 0 ? EMPTY_TRANSFER_VALUES : Object.freeze(result);
}

/** Parses a reflected comma-separated `value` content attribute into a frozen deduplicated array. */
export function parseTransferValueAttribute(attribute: string): readonly string[] {
  const trimmed = attribute.trim();
  if (trimmed.length === 0) return EMPTY_TRANSFER_VALUES;
  const parts = trimmed.split(',');
  const result: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const token = part.trim();
    if (token.length === 0 || seen.has(token)) continue;
    seen.add(token);
    result.push(token);
    if (result.length >= TRANSFER_LIST_MAX_VALUES) break;
  }
  return result.length === 0 ? EMPTY_TRANSFER_VALUES : Object.freeze(result);
}

/** Partitions catalog items into available (catalog order) and selected (value order). */
export function partitionTransferItems(
  catalog: TransferCatalog,
  selectedValues: readonly string[],
): {
  readonly available: readonly NormalizedTransferItem[];
  readonly selected: readonly NormalizedTransferItem[];
} {
  if (catalog.items.length === 0) {
    return { available: Object.freeze([]), selected: Object.freeze([]) };
  }
  const selectedSet = new Set(selectedValues);
  const available: NormalizedTransferItem[] = [];
  for (const item of catalog.items) {
    if (!selectedSet.has(item.value)) available.push(item);
  }
  const selected: NormalizedTransferItem[] = [];
  for (const val of selectedValues) {
    const found = catalog.byValue.get(val);
    if (found) selected.push(found);
  }
  return {
    available: Object.freeze(available),
    selected: Object.freeze(selected),
  };
}

/** Filters a pane's items using locale-aware accent-insensitive substring matching. */
export function filterTransferItems(
  items: readonly NormalizedTransferItem[],
  query: string,
  locale: string,
): readonly NormalizedTransferItem[] {
  const needle = prepareNeedle(query, locale);
  if (needle.length === 0) return items;
  const filtered: NormalizedTransferItem[] = [];
  for (const item of items) {
    const labelMatch = foldSearchText(item.label, locale).includes(needle);
    if (labelMatch) {
      filtered.push(item);
      continue;
    }
    if (item.description.length > 0 && foldSearchText(item.description, locale).includes(needle)) {
      filtered.push(item);
      continue;
    }
    if (item.group.length > 0 && foldSearchText(item.group, locale).includes(needle)) {
      filtered.push(item);
    }
  }
  return Object.freeze(filtered);
}

/**
 * Computes fixed-height virtual window slice bounds for a pane. Panes at or below
 * {@linkcode VIRTUALIZATION_THRESHOLD} render all rows naturally without windowing.
 */
export function computeVirtualWindow(
  totalCount: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight = VIRTUAL_ROW_HEIGHT,
  overscan = VIRTUAL_OVERSCAN,
): TransferWindowRange {
  const count = finiteCount(totalCount, 0);
  if (count <= VIRTUALIZATION_THRESHOLD) {
    return {
      virtualized: false,
      startIndex: 0,
      endIndex: count,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeightPx: 0,
    };
  }
  const safeRowHeight = Math.max(1, finiteNumber(rowHeight, VIRTUAL_ROW_HEIGHT));
  const safeViewport = Math.max(safeRowHeight, finiteNumber(viewportHeight, DEFAULT_VIEWPORT_HEIGHT));
  const safeOverscan = finiteCount(overscan, VIRTUAL_OVERSCAN);
  const totalHeightPx = count * safeRowHeight;
  const maxScroll = Math.max(0, totalHeightPx - safeViewport);
  const clampedScroll = clamp(finiteNumber(scrollTop, 0), 0, maxScroll);

  const firstVisible = Math.floor(clampedScroll / safeRowHeight);
  const visibleCount = Math.max(1, Math.ceil(safeViewport / safeRowHeight));
  const startIndex = Math.max(0, firstVisible - safeOverscan);
  const endIndex = Math.min(count, firstVisible + visibleCount + safeOverscan);

  return {
    virtualized: true,
    startIndex,
    endIndex,
    topSpacerPx: startIndex * safeRowHeight,
    bottomSpacerPx: Math.max(0, (count - endIndex) * safeRowHeight),
    totalHeightPx,
  };
}

/** Computes the minimal scroll offset keeping row `index` inside the visible virtual viewport. */
export function computeScrollTopForIndex(
  index: number,
  currentScrollTop: number,
  viewportHeight: number,
  totalCount: number,
  rowHeight = VIRTUAL_ROW_HEIGHT,
): number {
  const safeRowHeight = Math.max(1, finiteNumber(rowHeight, VIRTUAL_ROW_HEIGHT));
  const safeViewport = Math.max(safeRowHeight, finiteNumber(viewportHeight, DEFAULT_VIEWPORT_HEIGHT));
  const count = finiteCount(totalCount, 0);
  const maxScroll = Math.max(0, count * safeRowHeight - safeViewport);
  const current = clamp(finiteNumber(currentScrollTop, 0), 0, maxScroll);
  if (index < 0 || index >= count) return current;

  const rowTop = index * safeRowHeight;
  const rowBottom = rowTop + safeRowHeight;
  if (rowTop < current) return rowTop;
  if (rowBottom > current + safeViewport) return Math.min(maxScroll, rowBottom - safeViewport);
  return current;
}

/** Computes checked / indeterminate state for a pane's select-all checkbox over visible rows. */
export function computeSelectAllState(
  visibleItems: readonly NormalizedTransferItem[],
  checkedValues: ReadonlySet<string>,
): SelectAllState {
  let enabledCount = 0;
  let checkedCount = 0;
  for (const item of visibleItems) {
    if (item.disabled) continue;
    enabledCount += 1;
    if (checkedValues.has(item.value)) checkedCount += 1;
  }
  return {
    checked: enabledCount > 0 && checkedCount === enabledCount,
    indeterminate: checkedCount > 0 && checkedCount < enabledCount,
    enabledCount,
    checkedCount,
  };
}

/**
 * Applies a Shift+Click range selection across `visibleItems` between `anchorIndex` and
 * `targetIndex`, checking every non-disabled item in the inclusive span.
 */
export function applyRangeSelection(
  visibleItems: readonly NormalizedTransferItem[],
  currentChecked: ReadonlySet<string>,
  anchorIndex: number,
  targetIndex: number,
): ReadonlySet<string> {
  const next = new Set(currentChecked);
  const start = clamp(Math.min(anchorIndex, targetIndex), 0, Math.max(0, visibleItems.length - 1));
  const end = clamp(Math.max(anchorIndex, targetIndex), 0, Math.max(0, visibleItems.length - 1));
  for (let idx = start; idx <= end; idx += 1) {
    const item = visibleItems[idx];
    if (item && !item.disabled) next.add(item.value);
  }
  return next;
}

/** Moves `valuesToMove` into or out of `currentValues`, returning the new frozen array and moved subset. */
export function transferValues(
  currentValues: readonly string[],
  valuesToMove: readonly string[],
  direction: LyraTransferDirection,
): {
  readonly value: readonly string[];
  readonly moved: readonly string[];
} {
  if (valuesToMove.length === 0) {
    return { value: currentValues, moved: EMPTY_TRANSFER_VALUES };
  }
  if (direction === 'to-selected') {
    const existing = new Set(currentValues);
    const moved: string[] = [];
    for (const entry of valuesToMove) {
      if (currentValues.length + moved.length >= TRANSFER_LIST_MAX_VALUES) break;
      if (existing.has(entry)) continue;
      existing.add(entry);
      moved.push(entry);
    }
    if (moved.length === 0) return { value: currentValues, moved: EMPTY_TRANSFER_VALUES };
    return {
      value: Object.freeze([...currentValues, ...moved]),
      moved: Object.freeze(moved),
    };
  }
  const removeSet = new Set(valuesToMove);
  const kept: string[] = [];
  const moved: string[] = [];
  for (const entry of currentValues) {
    if (removeSet.has(entry)) moved.push(entry);
    else kept.push(entry);
  }
  if (moved.length === 0) return { value: currentValues, moved: EMPTY_TRANSFER_VALUES };
  return {
    value: kept.length === 0 ? EMPTY_TRANSFER_VALUES : Object.freeze(kept),
    moved: Object.freeze(moved),
  };
}

/** Checks whether the checked values inside `selectedItems` can move in `direction` (`up` | `down`). */
export function canReorderSelectedValues(
  selectedItems: readonly NormalizedTransferItem[],
  checkedValues: ReadonlySet<string>,
  direction: 'up' | 'down',
): boolean {
  if (selectedItems.length < 2 || checkedValues.size === 0) return false;
  if (direction === 'up') {
    for (let idx = 1; idx < selectedItems.length; idx += 1) {
      const current = selectedItems[idx]!;
      const previous = selectedItems[idx - 1]!;
      if (!current.disabled && checkedValues.has(current.value) && !checkedValues.has(previous.value)) {
        return true;
      }
    }
    return false;
  }
  for (let idx = selectedItems.length - 2; idx >= 0; idx -= 1) {
    const current = selectedItems[idx]!;
    const next = selectedItems[idx + 1]!;
    if (!current.disabled && checkedValues.has(current.value) && !checkedValues.has(next.value)) {
      return true;
    }
  }
  return false;
}

/** Moves checked enabled items inside the selected pane one step up or down, preserving uncataloged values. */
export function reorderSelectedValues(
  currentValues: readonly string[],
  catalog: TransferCatalog,
  checkedValues: ReadonlySet<string>,
  direction: 'up' | 'down',
): {
  readonly value: readonly string[];
  readonly changed: boolean;
  readonly firstMovedIndex: number;
  readonly movedCount: number;
} {
  const knownValues: string[] = [];
  const unknownValues: string[] = [];
  for (const entry of currentValues) {
    if (catalog.byValue.has(entry)) knownValues.push(entry);
    else unknownValues.push(entry);
  }

  const isMovable = (val: string): boolean => {
    const item = catalog.byValue.get(val);
    return Boolean(item && !item.disabled && checkedValues.has(val));
  };

  let changed = false;
  let firstMovedIndex = -1;
  let movedCount = 0;

  if (direction === 'up') {
    for (let idx = 1; idx < knownValues.length; idx += 1) {
      const curr = knownValues[idx]!;
      const prev = knownValues[idx - 1]!;
      if (isMovable(curr) && !isMovable(prev)) {
        knownValues[idx - 1] = curr;
        knownValues[idx] = prev;
        changed = true;
        if (firstMovedIndex === -1) firstMovedIndex = idx - 1;
        movedCount += 1;
      }
    }
  } else {
    for (let idx = knownValues.length - 2; idx >= 0; idx -= 1) {
      const curr = knownValues[idx]!;
      const next = knownValues[idx + 1]!;
      if (isMovable(curr) && !isMovable(next)) {
        knownValues[idx + 1] = curr;
        knownValues[idx] = next;
        changed = true;
        firstMovedIndex = idx + 1;
        movedCount += 1;
      }
    }
  }

  if (!changed) {
    return { value: currentValues, changed: false, firstMovedIndex: -1, movedCount: 0 };
  }
  return {
    value: Object.freeze([...knownValues, ...unknownValues]),
    changed: true,
    firstMovedIndex,
    movedCount,
  };
}

/** Finds the next enabled item index in `items` stepping by `+1` or `-1`, or `-1` when none exist. */
export function findNextEnabledIndex(
  items: readonly NormalizedTransferItem[],
  fromIndex: number,
  delta: 1 | -1,
): number {
  if (items.length === 0) return -1;
  if (fromIndex < 0 || fromIndex >= items.length) {
    const start = delta > 0 ? 0 : items.length - 1;
    for (let idx = start; idx >= 0 && idx < items.length; idx += delta) {
      if (!items[idx]!.disabled) return idx;
    }
    return -1;
  }
  for (let idx = fromIndex + delta; idx >= 0 && idx < items.length; idx += delta) {
    if (!items[idx]!.disabled) return idx;
  }
  return items[fromIndex]!.disabled ? -1 : fromIndex;
}
