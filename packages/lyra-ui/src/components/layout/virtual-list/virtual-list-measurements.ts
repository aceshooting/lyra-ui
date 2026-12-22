import { MeasuredOffsetIndex } from '../../../internal/measured-offset-index.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { DEFAULT_GROUP_ESTIMATE_PX } from './virtual-list-groups.js';
import type { LyraVirtualListIndexedSource, LyraVirtualListSource } from './virtual-list-types.js';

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
    if (Number.isNaN(key)) return 'number:NaN';
    if (Object.is(key, -0)) return 'number:-0';
  }
  return `${typeof key}:${String(key)}`;
}

export function rowIdentity(token: string, occurrence: number): string {
  return `${token.length}:${token}:${occurrence}`;
}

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

  /** Array prefix sums include group markers. Indexed and uniform-unkeyed sources stay O(1). */
  readonly offsetIndex = new MeasuredOffsetIndex(DEFAULT_ROW_ESTIMATE_PX, 0, {
    minimumHeight: 0,
    maximumTotal: Number.MAX_VALUE,
  });
  /** Rows whose measured height or group marker changed since the last rebuild. */
  readonly dirtyHeightIndices = new Set<number>();
  offsetDirtyStart = 0;
  appendIdentityStart = -1;
  readonly identityIndices = new Map<string, number>();
  private keyOccurrences = new Map<string, number>();
  rowKeys: VirtualListKey[] = [];
  /** Duplicate keys get distinct rows. Only the first matches `activeItemId`. */
  rowIdentities: string[] = [];
  /** Parsed `rowHeight`: a positive pixel number, or `null` for `'auto'` (measured) mode. */
  fixedRowHeight: number | null = null;
  /** True when fixed-height array source has no `keyFunction` and no groups: O(1) arithmetic mode. */
  uniformUnkeyed = false;
  /**
   * Auto heights follow live array identities. Indexed sources retain a bounded
   * window around the rendered rows.
   */
  readonly measuredHeights = new Map<string, number>();
  /** Pruned together with `measuredHeights`. */
  readonly measuredIndices = new Map<string, number>();
  /** Binary search these sorted indexes and cumulative deltas for sparse offsets. */
  private indexedMeasurementIndices: number[] = [];
  private indexedMeasurementDeltaPrefix: number[] = [0];
  private indexedMeasurementIndexDirty = true;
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

  constructor(host: VirtualListMeasurementsHost<T>, deps: VirtualListMeasurementsDeps<T>) {
    this.host = host;
    this.deps = deps;
    this.rowObserveFrame = new OwnedFrame(host);
  }

  get gridRowStride(): number {
    return finiteAdd(this.fixedRowHeight!, this.deps.gridGap());
  }

  clearRowMeasurements(): void {
    this.measuredHeights.clear();
    this.measuredIndices.clear();
    this.pendingRowMeasurements.clear();
    this.indexedMeasurementIndexDirty = true;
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

  rowHeightAt(index: number): number {
    if (this.fixedRowHeight != null) return this.fixedRowHeight;
    return this.measuredHeights.get(this.deps.onHostIdentityAt(index)) ?? DEFAULT_ROW_ESTIMATE_PX;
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

  indexedOffsetForIndex(index: number): number {
    const baseHeight = this.fixedRowHeight ?? DEFAULT_ROW_ESTIMATE_PX;
    let offset = index > Number.MAX_VALUE / baseHeight ? Number.MAX_VALUE : index * baseHeight;
    if (this.fixedRowHeight == null) {
      this.rebuildIndexedMeasurementIndex();
      let low = 0;
      let high = this.indexedMeasurementIndices.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (this.indexedMeasurementIndices[middle]! < index) low = middle + 1;
        else high = middle;
      }
      offset = finiteAdd(offset, this.indexedMeasurementDeltaPrefix[low] ?? 0);
    }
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

  offsetAt(index: number): number {
    const gridColumns = this.deps.gridColumns();
    const count = this.deps.itemCount();
    if (gridColumns) {
      if (index === count) return index > 0 ? this.rowBottomAt(index - 1) : 0;
      return Math.min(Number.MAX_VALUE, Math.floor(index / gridColumns) * this.gridRowStride);
    }
    if (isIndexedSource(this.deps.effectiveSource())) return this.indexedOffsetForIndex(index);
    if (this.uniformUnkeyed) {
      const h = this.fixedRowHeight!;
      return index > Number.MAX_VALUE / h ? Number.MAX_VALUE : index * h;
    }
    if (index >= this.offsetIndex.length) return this.offsetIndex.total;
    return this.offsetIndex.offsetOf(index) + this.deps.groupHeightAt(index);
  }

  groupTopAt(index: number): number {
    if (isIndexedSource(this.deps.effectiveSource())) {
      return Math.max(0, this.indexedOffsetForIndex(index) - this.deps.groupHeightAt(index));
    }
    if (this.uniformUnkeyed) return this.offsetAt(index);
    return this.offsetIndex.offsetOf(index);
  }

  rowBottomAt(index: number): number {
    if (this.deps.gridColumns()) return finiteAdd(this.offsetAt(index), this.fixedRowHeight!);
    if (isIndexedSource(this.deps.effectiveSource())) {
      return finiteAdd(this.indexedOffsetForIndex(index), this.rowHeightAt(index));
    }
    if (this.uniformUnkeyed) return this.offsetAt(index + 1);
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
    if (this.uniformUnkeyed) {
      if (offset <= 0) return 0;
      const h = this.fixedRowHeight!;
      let row = Math.floor(offset / h);
      if ((row + 1) * h <= offset) row += 1;
      else if (row * h > offset) row -= 1;
      return Math.max(0, Math.min(count - 1, row));
    }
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
    if (this.uniformUnkeyed) {
      if (offset <= 0) return 0;
      const h = this.fixedRowHeight!;
      let row = Math.ceil(offset / h) - 1;
      if ((row + 1) * h < offset) row += 1;
      else if (row * h >= offset) row -= 1;
      return Math.max(0, Math.min(count - 1, row));
    }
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

  recomputeOffsets(): void {
    const n = this.deps.itemCount();
    if (this.deps.groupPrefixDirty()) {
      this.deps.recomputeGroupHeightPrefix();
      this.deps.clearGroupPrefixDirty();
    }
    const effective = this.deps.effectiveSource();
    const indexed = isIndexedSource(effective);
    const grouped = this.deps.hasGroups();
    const nextUniformUnkeyed =
      !indexed && this.fixedRowHeight != null && !this.host.keyFunction && !grouped;

    if (indexed || nextUniformUnkeyed) {
      // Indexed and uniform-unkeyed fixed-height lists compute offsets in O(1) without per-row
      // Fenwick, identity, or key allocations.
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
    const heights = new Array<number>(Math.max(0, n - start));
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
    if (start === 0) this.offsetIndex.reset(heights, undefined, true);
    else this.offsetIndex.append(heights);
    this.rowIdentities = identities;
    for (const index of this.dirtyHeightIndices) {
      if (index < n) {
        this.offsetIndex.set(index, finiteAdd(this.deps.groupHeightAt(index), this.rowHeightAt(index)));
      }
    }
    this.dirtyHeightIndices.clear();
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
    let scrollAdjustment = 0;
    let changed = false;
    for (const [index, height] of observations) {
      if (!this.deps.hasGroupAt(index)) continue;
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
      this.applyPendingRowMeasurements();
      this.applyPendingGroupMeasurements();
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
    const indices = new Array<number>(retained.length);
    const prefix = new Array<number>(retained.length + 1);
    prefix[0] = 0;
    for (let position = 0; position < retained.length; position++) {
      const measurement = retained[position]!;
      indices[position] = measurement.index;
      prefix[position + 1] = finiteAdd(prefix[position]!, measurement.delta);
    }
    this.indexedMeasurementIndices = indices;
    this.indexedMeasurementDeltaPrefix = prefix;
    this.indexedMeasurementIndexDirty = false;
  }
}
