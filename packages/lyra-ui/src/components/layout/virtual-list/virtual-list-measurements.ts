import { finiteAdd, finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { DEFAULT_GROUP_ESTIMATE_PX, type VirtualListGroupsController } from './virtual-list-groups.js';
import { withoutBox } from './virtual-list-scroll.js';
import type { LyraVirtualListIndexedSource, LyraVirtualListSource } from './virtual-list-types.js';

function clampHeight(height: number, fallback: number): number {
  return typeof height === 'number' && height >= 0 && height <= Number.MAX_VALUE
    ? height + 0
    : finiteRange(height, fallback, 0, Number.MAX_VALUE);
}

function uniformIndex(offset: number, height: number, count: number, after: boolean): number {
  if (offset <= 0) return 0;
  let row = after ? Math.floor(offset / height) : Math.ceil(offset / height) - 1;
  if (after ? (row + 1) * height <= offset : (row + 1) * height < offset) row += 1;
  else if (after ? row * height > offset : row * height >= offset) row -= 1;
  return Math.max(0, Math.min(count - 1, row));
}

function mulCap(count: number, height: number): number {
  return count > Number.MAX_VALUE / height ? Number.MAX_VALUE : count * height;
}

/**
 * Packed flat `Float64Array` offset/size buffer: O(1) offset lookup, branchless unsigned binary
 * search over contiguous prefix sums, and incremental delta sweeps from the earliest resized row.
 */
export class PackedOffsetBuffer {
  private sizes = new Float64Array(0);
  private offsets = new Float64Array(1);
  private count = 0;
  private dirtyFrom = 0x7fffffff;
  private fallback: number;

  constructor(estimate = DEFAULT_ROW_ESTIMATE_PX) {
    this.fallback = finiteRange(estimate, DEFAULT_ROW_ESTIMATE_PX, 1, Number.MAX_VALUE);
  }

  get length(): number {
    return this.count;
  }

  get total(): number {
    this.flushDirty();
    return this.offsets[this.count]!;
  }

  reset(heights: readonly number[], estimate = this.fallback): void {
    this.fallback = finiteRange(estimate, Math.max(1, this.fallback), 1, Number.MAX_VALUE);
    const n = heights.length;
    this.count = n;
    if (n === 0) {
      this.sizes = new Float64Array(0);
      this.offsets = new Float64Array(1);
      this.dirtyFrom = 0x7fffffff;
      return;
    }
    if (this.sizes.length < n) {
      this.sizes = new Float64Array(n);
      this.offsets = new Float64Array(n + 1);
    }
    for (let i = 0; i < n; i += 1) this.sizes[i] = clampHeight(heights[i]!, this.fallback);
    this.dirtyFrom = 0;
    this.flushDirty();
  }

  append(heights: readonly number[]): void {
    const add = heights.length;
    if (add === 0) return;
    const start = this.count;
    const nextCount = start + add;
    if (nextCount > this.sizes.length) {
      let capacity = this.sizes.length || 16;
      while (capacity < nextCount) capacity *= 2;
      const nextSizes = new Float64Array(capacity);
      nextSizes.set(this.sizes.subarray(0, start));
      const nextOffsets = new Float64Array(capacity + 1);
      nextOffsets.set(this.offsets.subarray(0, start + 1));
      this.sizes = nextSizes;
      this.offsets = nextOffsets;
    }
    for (let i = 0; i < add; i += 1) this.sizes[start + i] = clampHeight(heights[i]!, this.fallback);
    if (start < this.dirtyFrom) this.dirtyFrom = start;
    this.count = nextCount;
  }

  set(index: number, height: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return;
    const prev = this.sizes[index]!;
    const next = clampHeight(height, prev);
    if (next === prev) return;
    this.sizes[index] = next;
    if (index < this.dirtyFrom) this.dirtyFrom = index;
  }

  flushDirty(): void {
    const start = this.dirtyFrom;
    const n = this.count;
    if (start >= n) return;
    const sizes = this.sizes;
    const offsets = this.offsets;
    let sum = offsets[start]!;
    for (let i = start; i < n; i += 1) {
      const next = sum + sizes[i]!;
      sum = next > Number.MAX_VALUE ? Number.MAX_VALUE : next;
      offsets[i + 1] = sum;
    }
    this.dirtyFrom = 0x7fffffff;
  }

  offsetOf(index: number): number {
    this.flushDirty();
    return this.offsets[finiteInteger(index, 0, 0, this.count)]!;
  }

  indexAt(px: number): number {
    return this.search(px, true);
  }

  indexBefore(px: number): number {
    return this.search(px, false);
  }

  private search(px: number, includeBoundary: boolean): number {
    const n = this.count;
    if (n === 0) return -1;
    this.flushDirty();
    const target = finiteRange(px, 0, 0, Number.MAX_VALUE);
    const offsets = this.offsets;
    let lo = 0;
    let hi = n - 1;
    if (includeBoundary) {
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (offsets[mid + 1]! <= target) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (offsets[mid]! < target) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
}

/** Fallback per-row height (px) used for any row that hasn't been measured
 *  yet in `row-height="auto"` mode -- close enough to a typical single-line
 *  chat-list row that the initial scrollbar/spacer size doesn't jump wildly
 *  once real measurements arrive. Irrelevant in fixed-`row-height` mode. */
export const DEFAULT_ROW_ESTIMATE_PX = 48;

export type VirtualListKey = string | number;

export function isIndexedSource<T>(
  source: LyraVirtualListSource<T>,
): source is LyraVirtualListIndexedSource<T> {
  // `resolveVirtualListSource()` makes `Array.isArray` safe even for guarded inputs.
  return !Array.isArray(source);
}

/** Element-wise identity over `length` positions, holes included: `every()` skips holes, which
 *  would call a hole filled by a later assignment unchanged. */
export function samePrefix(a: readonly unknown[], b: readonly unknown[], length: number): boolean {
  for (let index = 0; index < length; index += 1) {
    if (Object.hasOwn(a, index) !== Object.hasOwn(b, index) || !Object.is(a[index], b[index])) {
      return false;
    }
  }
  return true;
}

export function sameSequence(a: unknown, b: unknown): boolean {
  return (
    isRuntimeArray(a) && isRuntimeArray(b) && a.length === b.length && samePrefix(a, b, a.length)
  );
}

/** Preserve key type and signed zero in DOM attributes and row identities. */
export function domKeyToken(key: VirtualListKey): string {
  if (typeof key === 'number') {
    if (key > 0) return `number:${key}`;
    if (Number.isNaN(key)) return 'number:NaN';
    if (Object.is(key, -0)) return 'number:-0';
    return `number:${key}`;
  }
  return `string:${key}`;
}

export function rowIdentity(token: string, occurrence: number): string {
  return `${token.length}:${token}:${occurrence}`;
}

function keyTokenFromIdentity(identity: string): string {
  const sep = identity.indexOf(':');
  const len = Number(identity.slice(0, sep));
  return identity.slice(sep + 1, sep + 1 + len);
}

function rawKeyFromToken(token: string): VirtualListKey {
  if (token.startsWith('string:')) return token.slice(7);
  const raw = token.slice(7);
  return raw === '-0' ? -0 : Number(raw);
}

export const keyOfIdentity = (identity: string): VirtualListKey => rawKeyFromToken(keyTokenFromIdentity(identity));

/** How far from the measured rows a source without `indexOfKey` is searched for a row that has moved. */
const MOVED_ROW_REACH = 1000;

function flushObservations<Key>(
  observer: ResizeObserver | undefined,
  observed: ReadonlyMap<Key, HTMLElement>,
  deferred: Map<Key, HTMLElement>,
): void {
  for (const [key, element] of deferred) {
    if (observed.get(key) === element) observer?.observe(element);
  }
  deferred.clear();
}

function observeWindow<Key>(
  observer: ResizeObserver,
  current: ReadonlyMap<Key, HTMLElement>,
  observed: Map<Key, HTMLElement>,
  deferred: Map<Key, HTMLElement>,
  defer: boolean,
): void {
  for (const [key, element] of observed) {
    if (current.get(key) === element) continue;
    observer.unobserve(element);
    observed.delete(key);
    deferred.delete(key);
  }
  for (const [key, element] of current) {
    if (observed.has(key)) continue;
    observed.set(key, element);
    if (defer) deferred.set(key, element);
    else observer.observe(element);
  }
}

export interface VirtualListMeasurementsHost<T> extends HTMLElement {
  readonly keyFunction?: (item: T, index: number) => string | number;
  readonly activeItemId: VirtualListKey;
}

export interface VirtualListMeasurementsDeps<T> {
  readonly effectiveSource: () => LyraVirtualListSource<T>;
  readonly itemCount: () => number;
  readonly itemAt: (index: number) => T;
  readonly keyOf: (item: T, index: number) => VirtualListKey;
  readonly gridColumns: () => number;
  readonly gridGap: () => number;
  readonly hasGroups: () => boolean;
  readonly hasGroupAt: (index: number) => boolean;
  readonly groupHeightAt: (index: number) => number;
  readonly groupContributionThrough: (index: number) => number;
  readonly groupPrefixDirty: () => boolean;
  readonly clearGroupPrefixDirty: () => void;
  readonly markGroupPrefixDirty: () => void;
  readonly recomputeGroupHeightPrefix: () => void;
  readonly measuredGroupHeights: () => Map<number, number>;
  readonly scrollContainer: () => HTMLElement | undefined;
  readonly rawScrollTop: () => number;
  readonly isSmoothScrollPending: () => boolean;
  readonly isJumpDeferPending: () => boolean;
  readonly anchorScroll: (nextScrollTop: number) => void;
  readonly commitHeightMeasurements: (
    base: HTMLElement | undefined,
    oldScrollTop: number,
    scrollAdjustment: number,
  ) => void;
  readonly flushPendingViewportWidth: () => void;
  readonly onHostIdentityAt: (index: number) => string;
}

/**
 * Owns row/group `ResizeObserver` orchestration, sparse indexed measurement caches, Fenwick prefix
 * sums, and the O(1) uniform-unkeyed arithmetic offset path for `<lr-virtual-list>`.
 */
export class VirtualListMeasurementsController<T> {
  private readonly host: VirtualListMeasurementsHost<T>;
  private readonly deps: VirtualListMeasurementsDeps<T>;

  /** Packed prefix sums for keyed/grouped/auto-height arrays. Uniform fixed-height and indexed sources stay O(1). */
  readonly offsetIndex = new PackedOffsetBuffer(DEFAULT_ROW_ESTIMATE_PX);
  /** Rows whose measured height or group marker changed since the last rebuild. */
  readonly dirtyHeightIndices = new Set<number>();
  offsetDirtyStart = 0;
  appendIdentityStart = -1;
  readonly identityIndices = new Map<string, number>();
  private keyOccurrences = new Map<string, number>();
  rowKeys: VirtualListKey[] = [];
  /** Duplicate keys get distinct rows. Only the first matches `activeItemId`. */
  rowIdentities: string[] = [];
  /** Raised when keyed rows are replaced, and not when only their content changes. */
  private sequenceVersion = 0;
  /** Parsed `rowHeight`: a positive pixel number, or `null` for `'auto'` (measured) mode. */
  fixedRowHeight: number | null = null;
  /** True when fixed-height array source has no `keyFunction` and no groups: O(1) arithmetic mode. */
  uniformUnkeyed = false;
  /** True when every row has an identical height and no groups contribute extra offset. */
  uniformFixed = false;
  /**
   * Auto heights follow live array identities. Indexed sources retain a bounded
   * window around the rendered rows.
   */
  readonly measuredHeights = new Map<string, number>();
  /** Pruned together with `measuredHeights`. */
  readonly measuredIndices = new Map<string, number>();
  /** Binary search these packed sorted indexes and cumulative deltas for sparse offsets. */
  private indexedMeasurementIndices = new Float64Array(0);
  private indexedMeasurementDeltaPrefix = new Float64Array(1);
  private indexedMeasurementIndexDirty = true;
  /** Single-pass key-token height map used to remap shifted rows when an indexed source without
   *  `indexOfKey` updates its sequence. Consumed on the immediately following `computeRange()`. */
  private pendingRemapHeightsByToken = new Map<string, number>();
  /** A pure scroll must skip the O(n) offset rebuild and its per-item `keyFunction` calls. */
  offsetsDirty = true;
  /** Row identities depend only on the rows and `keyFunction`, not on measured heights. */
  identitiesDirty = true;
  /** Only item changes require `recomputeOffsets()` to prune stale measured keys. */
  itemsChangedPendingPrune = false;

  rowResizeObserver?: ResizeObserver;
  groupResizeObserver?: ResizeObserver;
  readonly observedRows = new Map<string, HTMLElement>();
  private readonly observedRowKeys = new WeakMap<HTMLElement, string>();
  private readonly observedRowIndices = new WeakMap<HTMLElement, number>();
  readonly observedGroups = new Map<number, HTMLElement>();
  private readonly observedGroupIndices = new WeakMap<HTMLElement, number>();
  /** Defer observation and extent changes until the resize delivery ends. */
  inResizeDelivery = false;
  readonly pendingRowMeasurements = new Map<string, { index: number; height: number }>();
  /** Raw group heights keyed by `startIndex`. */
  readonly pendingGroupMeasurements = new Map<number, number>();
  private readonly deferredRowObservations = new Map<string, HTMLElement>();
  private readonly deferredGroupObservations = new Map<number, HTMLElement>();
  private readonly rowObserveFrame: OwnedFrame;

  /** What the offsets were last made from. */
  private offsetSource?: LyraVirtualListSource<T>;
  private offsetKeyFunction?: VirtualListMeasurementsHost<T>['keyFunction'];

  constructor(host: VirtualListMeasurementsHost<T>, deps: VirtualListMeasurementsDeps<T>) {
    this.host = host;
    this.deps = deps;
    this.rowObserveFrame = new OwnedFrame(host);
  }

  /** The offsets as the next render will have them, from the assigned rows and the heights known so far.
   *  Nothing of this list changes. `refresh` means that the rows can have changed in place. */
  preview(
    groups: VirtualListGroupsController,
    grid: { readonly columns: number; readonly gap: number },
    fixedRowHeight: number | null,
    refresh: boolean,
  ): VirtualListMeasurementsController<T> {
    const next: VirtualListMeasurementsController<T> = new VirtualListMeasurementsController<T>(this.host, {
      ...this.deps,
      gridColumns: () => grid.columns,
      gridGap: () => grid.gap,
      hasGroups: () => groups.normalizedGroups.length > 0,
      groupHeightAt: (index) => groups.groupHeightAt(index),
      groupContributionThrough: (index) => groups.groupContributionThrough(index),
      groupPrefixDirty: () => false,
      onHostIdentityAt: (index) => next.identityAt(index),
    });
    next.fixedRowHeight = fixedRowHeight;
    if (fixedRowHeight === null && this.host.keyFunction === this.offsetKeyFunction) {
      for (const [identity, height] of this.measuredHeights) next.measuredHeights.set(identity, height);
      for (const [identity, index] of this.measuredIndices) next.measuredIndices.set(identity, index);
      const source = this.deps.effectiveSource();
      if (isIndexedSource(source) && (refresh || source !== this.offsetSource)) next.reconcileIndexedMeasurements();
    }
    next.recomputeOffsets();
    return next;
  }

  get gridColumns(): number {
    return this.deps.gridColumns();
  }

  get gridRowStride(): number {
    return finiteAdd(this.fixedRowHeight!, this.deps.gridGap());
  }

  clearRowMeasurements(): void {
    this.measuredHeights.clear();
    this.measuredIndices.clear();
    this.pendingRowMeasurements.clear();
    this.pendingRemapHeightsByToken.clear();
    this.indexedMeasurementIndexDirty = true;
  }

  /**
   * Reconciles measured row heights across an indexed-source sequence update instead of wiping all
   * measurements and tearing down `ResizeObserver`s. Sources without `keyAt` still clear because
   * row identity is purely positional; keyed sources preserve untouched rows at their same index and
   * remap shifted rows via `indexOfKey` or, without it, by the keys around their former place. Rows
   * further away get their height back in `hydrateIndexedWindowMeasurements()`.
   */
  reconcileIndexedMeasurements(): void {
    // Heights still waiting for their frame stay queued: a row that keeps its identity stays
    // observed and is not reported again, and a changed identity is dropped when they are applied.
    this.pendingRemapHeightsByToken.clear();
    const source = this.deps.effectiveSource();
    if (!isIndexedSource(source) || this.fixedRowHeight != null || !source.keyAt) {
      this.clearRowMeasurements();
      this.unobserveAllRows();
      return;
    }
    if (this.measuredIndices.size === 0) return;
    const count = this.deps.itemCount();
    const indexOfKey = source.indexOfKey;
    const nextHeights = new Map<string, number>();
    const nextIndices = new Map<string, number>();
    for (const [identity, oldIndex] of this.measuredIndices) {
      const height = this.measuredHeights.get(identity);
      if (height === undefined) continue;
      if (oldIndex >= 0 && oldIndex < count && this.deps.onHostIdentityAt(oldIndex) === identity) {
        nextHeights.set(identity, height);
        nextIndices.set(identity, oldIndex);
        continue;
      }
      const token = keyTokenFromIdentity(identity);
      if (indexOfKey) {
        const mappedIndex = indexOfKey(rawKeyFromToken(token));
        if (Number.isInteger(mappedIndex) && mappedIndex >= 0 && mappedIndex < count) {
          const nextIdentity = this.deps.onHostIdentityAt(mappedIndex);
          if (keyTokenFromIdentity(nextIdentity) === token) {
            nextHeights.set(nextIdentity, height);
            nextIndices.set(nextIdentity, mappedIndex);
            continue;
          }
        }
      } else {
        this.pendingRemapHeightsByToken.set(token, height);
      }
    }
    this.#findMovedNearby(count, (identity, index, height) => {
      nextHeights.set(identity, height);
      nextIndices.set(identity, index);
    });
    this.measuredHeights.clear();
    this.measuredIndices.clear();
    for (const [identity, height] of nextHeights) this.measuredHeights.set(identity, height);
    for (const [identity, index] of nextIndices) this.measuredIndices.set(identity, index);
    this.indexedMeasurementIndexDirty = true;
  }

  /** Looks for rows of a source without `indexOfKey` near where they were: it could only be read row by row. */
  #findMovedNearby(count: number, found: (identity: string, index: number, height: number) => void): void {
    const pending = this.pendingRemapHeightsByToken;
    if (!pending.size) return;
    let first = Infinity;
    let last = 0;
    for (const index of this.measuredIndices.values()) {
      first = Math.min(first, index);
      last = Math.max(last, index);
    }
    const start = Math.max(0, first - MOVED_ROW_REACH);
    const end = Math.min(count, last + MOVED_ROW_REACH, start + 10 * MOVED_ROW_REACH);
    for (let index = start; index < end && pending.size; index += 1) {
      const identity = this.deps.onHostIdentityAt(index);
      const token = keyTokenFromIdentity(identity);
      const height = pending.get(token);
      if (height === undefined) continue;
      pending.delete(token);
      found(identity, index, height);
    }
  }

  /** Before `reconcileIndexedMeasurements()`: other keys at the drawn rows make it another sequence. A row
   *  that was still loading had its index as its key. */
  noteReplacedRows(drawn: readonly { readonly index: number; readonly identity: string }[]): void {
    const count = this.deps.itemCount();
    if (drawn.some(({ index, identity }) => index < count && keyOfIdentity(identity) !== index &&
      this.deps.onHostIdentityAt(index) !== identity)) this.sequenceVersion += 1;
  }

  /** Consumes any single-pass remapped heights for the newly visible indexed window. */
  hydrateIndexedWindowMeasurements(renderStart: number, renderEnd: number): boolean {
    if (this.pendingRemapHeightsByToken.size === 0) return false;
    const pending = new Map(this.pendingRemapHeightsByToken);
    this.pendingRemapHeightsByToken.clear();
    const source = this.deps.effectiveSource();
    if (!isIndexedSource(source) || this.fixedRowHeight != null || renderEnd < renderStart) {
      return false;
    }
    let hydrated = false;
    for (let index = renderStart; index <= renderEnd; index += 1) {
      const identity = this.deps.onHostIdentityAt(index);
      if (this.measuredHeights.has(identity)) continue;
      const height = pending.get(keyTokenFromIdentity(identity));
      if (height !== undefined) {
        this.measuredHeights.set(identity, height);
        this.measuredIndices.set(identity, index);
        hydrated = true;
      }
    }
    if (hydrated) this.indexedMeasurementIndexDirty = true;
    return hydrated;
  }

  unobserveAllRows(): void {
    for (const row of this.observedRows.values()) this.rowResizeObserver?.unobserve(row);
    this.observedRows.clear();
    this.deferredRowObservations.clear();
  }

  unobserveAllGroups(): void {
    for (const marker of this.observedGroups.values()) this.groupResizeObserver?.unobserve(marker);
    this.observedGroups.clear();
    this.deferredGroupObservations.clear();
  }

  resetOwnerRealm(): void {
    this.rowResizeObserver?.disconnect();
    this.rowResizeObserver = undefined;
    this.groupResizeObserver?.disconnect();
    this.groupResizeObserver = undefined;
    this.observedRows.clear();
    this.observedGroups.clear();
    this.deferredRowObservations.clear();
    this.deferredGroupObservations.clear();
    this.inResizeDelivery = false;
    this.pendingRowMeasurements.clear();
    this.pendingGroupMeasurements.clear();
    this.pendingRemapHeightsByToken.clear();
    this.rowObserveFrame.cancel();
  }

  identityAt(index: number, item?: T, hasItem = false): string {
    const source = this.deps.effectiveSource();
    if (!hasItem && this.host.keyFunction) item = this.deps.itemAt(index);
    if (!isIndexedSource(source)) {
      if (this.uniformUnkeyed) return rowIdentity(domKeyToken(index), 0);
      const identity = this.rowIdentities[index];
      if (identity != null) return identity;
    }
    return rowIdentity(domKeyToken(this.deps.keyOf(item as T, index)), index);
  }

  /** Names the end of the current rows; another sequence has another name, even with the same last row. */
  sequenceEnd(count: number): string {
    return `${this.sequenceVersion}:${this.deps.onHostIdentityAt(count - 1)}`;
  }

  rowHeightAt(index: number): number {
    if (this.fixedRowHeight != null) return this.fixedRowHeight;
    // The offset searches probe rows all over an indexed source: only a measured one needs its key.
    if (isIndexedSource(this.deps.effectiveSource())) {
      this.rebuildIndexedMeasurementIndex();
      if (this.indexedMeasurementIndices[this.measuredBefore(index)] !== index) return DEFAULT_ROW_ESTIMATE_PX;
    }
    return this.rowHeightOf(this.deps.onHostIdentityAt(index));
  }

  /** The height of a drawn row, also after the source has changed and has another row at its index. */
  rowHeightOf(identity: string): number {
    return this.fixedRowHeight ?? this.measuredHeights.get(identity) ?? DEFAULT_ROW_ESTIMATE_PX;
  }

  resolveArrayActiveIndex(activeItemId: VirtualListKey, count: number): number {
    if (this.uniformUnkeyed) {
      return typeof activeItemId === 'number' &&
        Number.isInteger(activeItemId) &&
        !Object.is(activeItemId, -0) &&
        activeItemId >= 0 &&
        activeItemId < count
        ? activeItemId
        : -1;
    }
    return this.identityIndices.get(rowIdentity(domKeyToken(activeItemId), 0)) ?? -1;
  }

  /** How many measured rows of an indexed source come before `index`. */
  private measuredBefore(index: number): number {
    const indices = this.indexedMeasurementIndices;
    let low = 0;
    let high = indices.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (indices[middle]! < index) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  indexedOffsetForIndex(index: number): number {
    const baseHeight = this.fixedRowHeight ?? DEFAULT_ROW_ESTIMATE_PX;
    let offset = index > Number.MAX_VALUE / baseHeight ? Number.MAX_VALUE : index * baseHeight;
    if (this.fixedRowHeight == null && this.measuredIndices.size > 0) {
      this.rebuildIndexedMeasurementIndex();
      offset = finiteAdd(offset, this.indexedMeasurementDeltaPrefix[this.measuredBefore(index)] ?? 0);
    }
    if (!this.deps.hasGroups()) return offset;
    return Math.max(0, finiteAdd(offset, this.deps.groupContributionThrough(index)));
  }

  pruneIndexedMeasurements(renderStart: number, renderEnd: number, overscan: number): boolean {
    if (
      !isIndexedSource(this.deps.effectiveSource()) ||
      this.fixedRowHeight != null ||
      renderEnd < renderStart
    ) {
      return false;
    }
    const renderedCount = renderEnd - renderStart + 1;
    const retentionRows = Math.max(renderedCount, overscan * 4);
    const firstRetained = Math.max(0, renderStart - retentionRows);
    const lastRetained = Math.min(this.deps.itemCount() - 1, renderEnd + retentionRows);
    let removedDeltaBeforeWindow = 0;
    let pruned = false;
    for (const [identity, measuredIndex] of this.measuredIndices) {
      if (measuredIndex < firstRetained || measuredIndex > lastRetained) {
        const height = this.measuredHeights.get(identity);
        if (height !== undefined && measuredIndex < firstRetained) {
          removedDeltaBeforeWindow = finiteAdd(
            removedDeltaBeforeWindow,
            height - DEFAULT_ROW_ESTIMATE_PX,
          );
        }
        this.measuredIndices.delete(identity);
        this.measuredHeights.delete(identity);
        pruned = true;
      }
    }
    if (pruned) {
      this.indexedMeasurementIndexDirty = true;
      if (removedDeltaBeforeWindow !== 0 && !this.deps.isSmoothScrollPending()) {
        this.deps.anchorScroll(this.deps.rawScrollTop() - removedDeltaBeforeWindow);
      }
    }
    return pruned;
  }

  private uniformRowHeight(): number | null {
    if (this.uniformFixed) return this.fixedRowHeight!;
    if (
      this.fixedRowHeight == null &&
      this.measuredIndices.size === 0 &&
      !this.deps.hasGroups() &&
      isIndexedSource(this.deps.effectiveSource())
    ) {
      return DEFAULT_ROW_ESTIMATE_PX;
    }
    return null;
  }

  /** `count` is where the list ends: a grid has no gap after its last line. */
  offsetAt(index: number, count = this.deps.itemCount()): number {
    const gridColumns = this.deps.gridColumns();
    if (gridColumns) {
      if (index === count) return index > 0 ? this.rowBottomAt(index - 1) : 0;
      return Math.min(Number.MAX_VALUE, Math.floor(index / gridColumns) * this.gridRowStride);
    }
    const uniformH = this.uniformRowHeight();
    if (uniformH !== null) return mulCap(index, uniformH);
    if (isIndexedSource(this.deps.effectiveSource())) return this.indexedOffsetForIndex(index);
    if (index >= this.offsetIndex.length) return this.offsetIndex.total;
    return this.offsetIndex.offsetOf(index) + this.deps.groupHeightAt(index);
  }

  groupTopAt(index: number): number {
    const uniformH = this.uniformRowHeight();
    if (uniformH !== null) return mulCap(index, uniformH);
    if (isIndexedSource(this.deps.effectiveSource())) {
      return Math.max(0, this.indexedOffsetForIndex(index) - this.deps.groupHeightAt(index));
    }
    return this.offsetIndex.offsetOf(index);
  }

  rowBottomAt(index: number): number {
    if (this.deps.gridColumns()) return finiteAdd(this.offsetAt(index), this.fixedRowHeight!);
    const uniformH = this.uniformRowHeight();
    if (uniformH !== null) return mulCap(index + 1, uniformH);
    if (isIndexedSource(this.deps.effectiveSource())) {
      return finiteAdd(this.indexedOffsetForIndex(index), this.rowHeightAt(index));
    }
    return this.offsetIndex.offsetOf(index + 1);
  }

  /** First item index whose bottom edge is at/after `offset`. */
  findIndexAtOrAfter(offset: number): number {
    const count = this.deps.itemCount();
    const gridColumns = this.deps.gridColumns();
    if (gridColumns) {
      const lastRow = Math.floor((count - 1) / gridColumns);
      const row = this.gridRowAt(offset);
      const inGap =
        this.deps.gridGap() > 0 && offset >= row * this.gridRowStride + this.fixedRowHeight!;
      return Math.max(0, Math.min(lastRow, inGap ? row + 1 : row)) * gridColumns;
    }
    const uniformH = this.uniformRowHeight();
    if (uniformH !== null) return uniformIndex(offset, uniformH, count, true);
    if (!isIndexedSource(this.deps.effectiveSource())) {
      return offset < 0 ? 0 : this.offsetIndex.indexAt(offset);
    }
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (this.rowBottomAt(mid) <= offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Last item index whose entry top is strictly before `offset`. */
  findIndexAtOrBefore(offset: number): number {
    const count = this.deps.itemCount();
    const gridColumns = this.deps.gridColumns();
    if (gridColumns) {
      const row = this.gridRowAt(offset);
      const rowLimit = offset > row * this.gridRowStride ? row + 1 : row;
      return Math.max(0, Math.min(count, rowLimit * gridColumns) - 1);
    }
    const uniformH = this.uniformRowHeight();
    if (uniformH !== null) return uniformIndex(offset, uniformH, count, false);
    if (!isIndexedSource(this.deps.effectiveSource())) return this.offsetIndex.indexBefore(offset);
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = lo + Math.ceil((hi - lo) / 2);
      if (this.groupTopAt(mid) < offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private applyDirtyHeights(n: number): void {
    if (this.dirtyHeightIndices.size === 0) return;
    for (const index of this.dirtyHeightIndices) {
      if (index < n) {
        this.offsetIndex.set(
          index,
          finiteAdd(this.deps.groupHeightAt(index), this.rowHeightAt(index)),
        );
      }
    }
    this.offsetIndex.flushDirty();
    this.dirtyHeightIndices.clear();
  }

  recomputeOffsets(): void {
    const n = this.deps.itemCount();
    if (this.deps.groupPrefixDirty()) {
      this.deps.recomputeGroupHeightPrefix();
      this.deps.clearGroupPrefixDirty();
    }
    const effective = this.deps.effectiveSource();
    this.offsetSource = effective;
    this.offsetKeyFunction = this.host.keyFunction;
    const indexed = isIndexedSource(effective);
    const grouped = this.deps.hasGroups();
    this.uniformFixed = this.fixedRowHeight != null && !grouped;
    const nextUniformUnkeyed = !indexed && this.uniformFixed && !this.host.keyFunction;

    if (indexed || nextUniformUnkeyed) {
      // Indexed and uniform-unkeyed fixed-height lists compute offsets in O(1) without per-row
      // offset, identity, or key allocations.
      this.uniformUnkeyed = nextUniformUnkeyed;
      this.offsetIndex.reset([]);
      this.dirtyHeightIndices.clear();
      this.rowIdentities = [];
      this.rowKeys = [];
      this.identityIndices.clear();
      this.keyOccurrences.clear();
      this.identitiesDirty = false;
      this.itemsChangedPendingPrune = false;
      return;
    }

    const wasUniformUnkeyed = this.uniformUnkeyed;
    this.uniformUnkeyed = false;
    if (wasUniformUnkeyed) {
      this.identitiesDirty = true;
      this.offsetDirtyStart = 0;
      this.appendIdentityStart = -1;
    }

    const source = effective as readonly T[];
    const keyFunction = this.host.keyFunction;
    const append = this.appendIdentityStart >= 0;
    const start = this.identitiesDirty && !append ? 0 : Math.min(n, this.offsetDirtyStart);

    // Pure height-measurement update: apply only dirty indices and sweep deltas from the earliest one.
    if (
      !this.identitiesDirty &&
      !this.itemsChangedPendingPrune &&
      !this.uniformFixed &&
      start >= n &&
      this.offsetIndex.length === n
    ) {
      this.applyDirtyHeights(n);
      return;
    }

    const buildOffsets = !this.uniformFixed;
    const heights = buildOffsets ? new Array<number>(Math.max(0, n - start)) : null;
    const pruneStale = this.itemsChangedPendingPrune && !append && this.fixedRowHeight == null;
    const liveKeys = pruneStale ? new Set<string>() : null;
    const occurrences = append ? this.keyOccurrences : new Map<string, number>();
    if (this.identitiesDirty && !append) {
      this.identityIndices.clear();
      this.rowKeys = [];
    }
    const reuse = !this.identitiesDirty && this.rowIdentities.length === n;
    const identities = reuse || append ? this.rowIdentities : new Array<string>(n);
    for (let i = start; i < n; i++) {
      if (!reuse) {
        const raw = keyFunction ? keyFunction(source[i]!, i) : i;
        const key = typeof raw === 'string' || typeof raw === 'number' ? raw : i;
        const token = domKeyToken(key);
        const occurrence = occurrences.get(token) ?? 0;
        occurrences.set(token, occurrence + 1);
        identities[i] = rowIdentity(token, occurrence);
        this.rowKeys[i] = key;
        this.identityIndices.set(identities[i]!, i);
      }
      if (heights) {
        const identity = identities[i]!;
        let h: number;
        if (this.fixedRowHeight != null) {
          h = this.fixedRowHeight;
        } else {
          liveKeys?.add(identity);
          h = this.measuredHeights.get(identity) ?? DEFAULT_ROW_ESTIMATE_PX;
        }
        heights[i - start] = grouped ? finiteAdd(this.deps.groupHeightAt(i), h) : h;
      }
    }
    if (heights) {
      if (start === 0) this.offsetIndex.reset(heights);
      else this.offsetIndex.append(heights);
      this.applyDirtyHeights(n);
    } else {
      this.offsetIndex.reset([]);
      this.dirtyHeightIndices.clear();
    }
    // A list that kept no identities until now has nothing to compare its rows with.
    if (!wasUniformUnkeyed && identities.some((identity, index) => identity !== this.rowIdentities[index])) {
      this.sequenceVersion += 1;
    }
    this.rowIdentities = identities;
    if (!reuse) this.keyOccurrences = occurrences;
    this.identitiesDirty = false;
    this.itemsChangedPendingPrune = false;
    if (liveKeys) {
      for (const key of this.measuredHeights.keys()) {
        if (!liveKeys.has(key)) {
          this.measuredHeights.delete(key);
          this.measuredIndices.delete(key);
          this.indexedMeasurementIndexDirty = true;
        }
      }
    }
  }

  readonly onRowsResized = (entries: ResizeObserverEntry[]): void => {
    this.beginResizeDelivery();
    if (this.fixedRowHeight != null) return;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const key = this.observedRowKeys.get(row);
      const index = this.observedRowIndices.get(row);
      if (key === undefined || index === undefined) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
      this.pendingRowMeasurements.set(key, { index, height });
    }
    if (!this.inResizeDelivery) this.applyPendingRowMeasurements();
  };

  applyPendingRowMeasurements(): void {
    if (this.pendingRowMeasurements.size === 0) return;
    const observations = [...this.pendingRowMeasurements];
    this.pendingRowMeasurements.clear();
    if (this.fixedRowHeight != null) return;
    const base = this.deps.scrollContainer();
    const oldScrollTop = this.deps.rawScrollTop();
    // Rows of a list that is not displayed report no height. Their real one is still the last.
    const hidden = withoutBox(base);
    let scrollAdjustment = 0;
    let changed = false;
    const indexed = isIndexedSource(this.deps.effectiveSource());
    const count = this.deps.itemCount();
    const measuredByIndex = indexed ? new Map<number, string>() : undefined;
    if (measuredByIndex) {
      for (const [identity, index] of this.measuredIndices) measuredByIndex.set(index, identity);
    }
    for (const [key, observation] of observations) {
      const index = indexed ? observation.index : this.identityIndices.get(key);
      if (index === undefined) continue;
      const { height } = observation;
      if (hidden && height === 0) continue;
      if (indexed && (index < 0 || index >= count || this.deps.onHostIdentityAt(index) !== key)) {
        continue;
      }
      const previousKey = measuredByIndex?.get(index) ?? key;
      const prev = this.measuredHeights.get(previousKey);
      const replaced = previousKey !== key;
      if (replaced || prev === undefined || Math.abs(prev - height) > 0.5) {
        const oldHeight = prev ?? DEFAULT_ROW_ESTIMATE_PX;
        const oldBottom = indexed
          ? finiteAdd(this.offsetAt(index), oldHeight)
          : this.rowBottomAt(index);
        this.dirtyHeightIndices.add(index);
        if (replaced) {
          this.measuredHeights.delete(previousKey);
          this.measuredIndices.delete(previousKey);
        }
        this.measuredHeights.set(key, height);
        this.measuredIndices.set(key, index);
        measuredByIndex?.set(index, key);
        if (oldBottom <= oldScrollTop) scrollAdjustment += height - oldHeight;
        changed = true;
      }
    }
    if (changed) {
      this.indexedMeasurementIndexDirty = true;
      this.deps.commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
    }
  }

  readonly onGroupsResized = (entries: ResizeObserverEntry[]): void => {
    this.beginResizeDelivery();
    for (const entry of entries) {
      const marker = entry.target as HTMLElement;
      const index = this.observedGroupIndices.get(marker);
      if (index === undefined || !this.deps.hasGroupAt(index)) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
      if (!Number.isFinite(height) || height < 0) continue;
      this.pendingGroupMeasurements.set(index, height);
    }
    if (!this.inResizeDelivery) this.applyPendingGroupMeasurements();
  };

  applyPendingGroupMeasurements(): void {
    if (this.pendingGroupMeasurements.size === 0) return;
    const observations = [...this.pendingGroupMeasurements];
    this.pendingGroupMeasurements.clear();
    const base = this.deps.scrollContainer();
    const oldScrollTop = this.deps.rawScrollTop();
    const measuredGroupHeights = this.deps.measuredGroupHeights();
    const hidden = withoutBox(base);
    let scrollAdjustment = 0;
    let changed = false;
    for (const [index, height] of observations) {
      if (!this.deps.hasGroupAt(index) || (hidden && height === 0)) continue;
      const previous = measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
      if (Math.abs(previous - height) <= 0.5) continue;
      const oldRowTop = this.offsetAt(index);
      this.dirtyHeightIndices.add(index);
      this.deps.markGroupPrefixDirty();
      measuredGroupHeights.set(index, height);
      if (oldRowTop <= oldScrollTop) scrollAdjustment += height - previous;
      changed = true;
    }
    if (changed) this.deps.commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
  }

  beginResizeDelivery(): void {
    this.inResizeDelivery = true;
    if (this.rowObserveFrame.pending) return;
    if (!this.host.ownerDocument.defaultView || !this.host.isConnected) {
      this.inResizeDelivery = false;
      return;
    }
    this.rowObserveFrame.schedule(() => {
      this.inResizeDelivery = false;
      this.deps.flushPendingViewportWidth();
      flushObservations(this.rowResizeObserver, this.observedRows, this.deferredRowObservations);
      flushObservations(
        this.groupResizeObserver,
        this.observedGroups,
        this.deferredGroupObservations,
      );
      if (!this.deps.isJumpDeferPending()) {
        this.applyPendingRowMeasurements();
        this.applyPendingGroupMeasurements();
      }
    });
  }

  /** Unobserve rows as they leave the window so detached elements can be collected. */
  syncRowObservers(
    windowed: readonly { identity: string; index: number }[],
    rowElements: ReadonlyMap<string, HTMLElement>,
  ): void {
    const ro = this.rowResizeObserver;
    if (!ro) return;
    if (this.fixedRowHeight != null) {
      for (const el of this.observedRows.values()) ro.unobserve(el);
      this.observedRows.clear();
      this.deferredRowObservations.clear();
      return;
    }
    const current = new Map<string, HTMLElement>();
    for (const { identity, index } of windowed) {
      const el = rowElements.get(identity);
      if (!el) continue;
      current.set(identity, el);
      this.observedRowKeys.set(el, identity);
      this.observedRowIndices.set(el, index);
    }
    observeWindow(
      ro,
      current,
      this.observedRows,
      this.deferredRowObservations,
      this.inResizeDelivery,
    );
  }

  /** Watches only the real, windowed group markers; position-only anchors have no box to measure. */
  syncGroupObservers(groupElements: ReadonlyMap<number, HTMLElement>): void {
    const observer = this.groupResizeObserver;
    if (!observer) return;
    for (const [index, marker] of groupElements) this.observedGroupIndices.set(marker, index);
    observeWindow(
      observer,
      groupElements,
      this.observedGroups,
      this.deferredGroupObservations,
      this.inResizeDelivery,
    );
  }

  private gridRowAt(offset: number): number {
    const height = this.gridRowStride;
    const row = Math.floor(offset / height);
    if ((row + 1) * height <= offset) return row + 1;
    if (row * height > offset) return row - 1;
    return row;
  }

  private rebuildIndexedMeasurementIndex(): void {
    if (!this.indexedMeasurementIndexDirty) return;
    const retained: Array<{ index: number; delta: number }> = [];
    for (const [identity, index] of this.measuredIndices) {
      const height = this.measuredHeights.get(identity);
      if (height !== undefined) {
        retained.push({ index, delta: height - DEFAULT_ROW_ESTIMATE_PX });
      }
    }
    retained.sort((a, b) => a.index - b.index);
    const len = retained.length;
    const indices = new Float64Array(len);
    const prefix = new Float64Array(len + 1);
    prefix[0] = 0;
    for (let position = 0; position < len; position++) {
      const measurement = retained[position]!;
      indices[position] = measurement.index;
      prefix[position + 1] = finiteAdd(prefix[position]!, measurement.delta);
    }
    this.indexedMeasurementIndices = indices;
    this.indexedMeasurementDeltaPrefix = prefix;
    this.indexedMeasurementIndexDirty = false;
  }
}
