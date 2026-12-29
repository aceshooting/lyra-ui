import { MeasuredOffsetIndex } from '../../../internal/measured-offset-index.js';
import { clamp } from '../../../internal/numbers.js';
import type { RowWindow } from '../../../internal/row-window.js';
import type { NormalizedLogRecord } from './log-viewer-model.js';

/** Height of a row before any row was measured. */
const INITIAL_ROW_ESTIMATE_PX = 36;
/** Measured single rows needed before their median replaces the initial estimate. */
const CALIBRATION_SAMPLES = 5;
/** Height differences below this are layout rounding, not a change. */
const HEIGHT_TOLERANCE_PX = 0.1;

/** A row and how far its top edge lies above the top edge of the viewport. */
export interface LogRowAnchor {
  readonly record: NormalizedLogRecord;
  readonly delta: number;
}

/** @internal Whether two records hold the same line; level and fields are not compared. */
export function isSameEntry(a: NormalizedLogRecord, b: NormalizedLogRecord): boolean {
  return (
    a.message === b.message &&
    a.entry.id === b.entry.id &&
    a.timestampMs === b.timestampMs &&
    a.rawTimestamp === b.rawTimestamp &&
    a.source === b.source &&
    a.note === b.note
  );
}

/** `shift` so that `next[i]` continues `previous[i + shift]`, or undefined for unrelated lists. */
function alignmentShift(
  previous: readonly NormalizedLogRecord[],
  head: number,
  next: readonly NormalizedLogRecord[],
): number | undefined {
  const firstNext = next[0];
  const firstPrevious = previous[head];
  if (!firstNext || !firstPrevious) return undefined;
  for (let index = head; index < previous.length; index += 1) {
    if (isSameEntry(previous[index]!, firstNext)) return index;
  }
  const inNext = next.findIndex((record) => isSameEntry(record, firstPrevious));
  return inNext < 0 ? undefined : head - inNext;
}

/**
 * Offsets of the filtered log rows, from measured heights where a row was mounted and an estimate
 * elsewhere. Rows are addressed by their position after `head`, the evicted front of the shared
 * array, so appending and evicting stay logarithmic instead of re-indexing every row.
 */
export class LogRowGeometry {
  private readonly index = new MeasuredOffsetIndex(INITIAL_ROW_ESTIMATE_PX);
  private rows: readonly NormalizedLogRecord[] = [];
  private head = 0;
  private measured = new WeakMap<NormalizedLogRecord, number>();
  private estimate = INITIAL_ROW_ESTIMATE_PX;
  private calibrated = false;

  /** Follows the viewer's filtered rows: the same array grows and evicts in place, a new one re-indexes. */
  sync(rows: readonly NormalizedLogRecord[], head: number): void {
    if (rows === this.rows && rows.length >= this.index.length) this.index.resize(rows.length);
    else this.reindex(rows);
    this.head = head;
  }

  private reindex(rows: readonly NormalizedLogRecord[]): void {
    this.rows = rows;
    const { estimate, measured } = this;
    this.index.reset(rows.map((record) => measured.get(record) ?? estimate), estimate, true);
  }

  get count(): number {
    return this.rows.length - this.head;
  }

  get total(): number {
    return this.offsetOf(this.count);
  }

  offsetOf(position: number): number {
    return this.index.offsetOf(this.head + position) - this.index.offsetOf(this.head);
  }

  heightAt(position: number): number {
    return this.index.heightAt(this.head + position);
  }

  private positionAt(offset: number): number {
    return Math.max(0, this.index.indexAt(offset + this.index.offsetOf(this.head)) - this.head);
  }

  /** Rows intersecting the viewport plus `overscan` on each side, and a `pinned` row outside them. */
  window(scrollTop: number, viewport: number, overscan: number, pinned?: number): RowWindow {
    const count = this.count;
    if (count <= 0) return { start: 0, endExclusive: 0 };
    const top = clamp(scrollTop, 0, Math.max(0, this.total - viewport));
    const base = this.index.offsetOf(this.head);
    const first = this.positionAt(top);
    const last = Math.max(first, this.index.indexBefore(base + top + viewport) - this.head);
    const start = Math.max(0, first - overscan);
    const endExclusive = Math.min(count, last + 1 + overscan);
    return pinned !== undefined && pinned >= 0 && pinned < count && (pinned < start || pinned >= endExclusive)
      ? { start, endExclusive, pinned }
      : { start, endExclusive };
  }

  /** Position of a record in the filtered rows (ordered by sequence), or -1. */
  positionOf(record: NormalizedLogRecord): number {
    let low = this.head;
    let high = this.rows.length - 1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      const candidate = this.rows[middle]!;
      if (candidate === record) return middle - this.head;
      if (candidate.sequence < record.sequence) low = middle + 1;
      else high = middle - 1;
    }
    return -1;
  }

  /** The first visible row. A list at its very top has none, so it stays at the top. */
  anchorAt(scrollTop: number): LogRowAnchor | undefined {
    if (this.count <= 0 || scrollTop <= 0) return undefined;
    const position = this.positionAt(scrollTop);
    return { record: this.rows[this.head + position]!, delta: scrollTop - this.offsetOf(position) };
  }

  /** Scroll offset that shows `anchor` where it was; the top when its row is gone. */
  topOf(anchor: LogRowAnchor | undefined): number {
    const position = anchor ? this.positionOf(anchor.record) : -1;
    if (position < 0) return 0;
    const top = this.offsetOf(position);
    // A row that became shorter than its hidden part is shown from its start.
    return anchor!.delta < this.heightAt(position) ? top + anchor!.delta : top;
  }

  /** The scroll offset nearest to `scrollTop` that shows a row, from its start when it is taller. */
  revealTop(position: number, scrollTop: number, viewport: number): number {
    const top = this.offsetOf(position);
    const bottom = top + this.heightAt(position);
    if (top < scrollTop) return top;
    return bottom > scrollTop + viewport ? Math.min(top, bottom - viewport) : scrollTop;
  }

  /** The row one viewport after (`1`) or before (`-1`) a row, at least one row away. */
  pageFrom(position: number, direction: 1 | -1, viewport: number): number {
    const target = this.offsetOf(position) + direction * viewport;
    if (direction > 0) return Math.min(this.count - 1, Math.max(position + 1, this.positionAt(target)));
    if (target <= 0) return 0;
    const reached = this.positionAt(target);
    return Math.max(0, Math.min(position - 1, this.offsetOf(reached) < target ? reached + 1 : reached));
  }

  /** Stores a mounted row's height. Returns whether any offset changed. */
  measure(record: NormalizedLogRecord, height: number): boolean {
    if (!Number.isFinite(height) || height <= 0) return false;
    this.measured.set(record, height);
    const position = this.positionOf(record);
    if (position < 0 || Math.abs(this.heightAt(position) - height) < HEIGHT_TOLERANCE_PX) return false;
    this.index.set(this.head + position, height);
    return true;
  }

  /** Takes the median of the first measured rows as the estimate of the others. */
  calibrate(heights: readonly number[]): boolean {
    if (this.calibrated || heights.length < CALIBRATION_SAMPLES) return false;
    this.calibrated = true;
    const median = [...heights].sort((a, b) => a - b)[heights.length >>> 1]!;
    if (Math.abs(median - this.estimate) < HEIGHT_TOLERANCE_PX) return false;
    this.estimate = median;
    this.reindex(this.rows);
    return true;
  }

  /** Drops the measured heights of `records`, for rows that changed while they were not mounted. */
  forget(records: readonly NormalizedLogRecord[]): void {
    for (const record of records) this.measured.delete(record);
    this.reindex(this.rows);
  }

  /** Drops every measured height, for a change that affects all rows. */
  forgetAll(): void {
    this.measured = new WeakMap();
    this.calibrated = false;
    this.reindex(this.rows);
  }

  /**
   * Hands the heights of replaced records to the records of the same entries, so assigning a grown
   * or shifted copy of the log keeps its offsets. Returns the anchor on its new record.
   */
  carryHeights(
    previous: readonly NormalizedLogRecord[],
    head: number,
    next: readonly NormalizedLogRecord[],
    anchor: LogRowAnchor | undefined,
    changed: (record: NormalizedLogRecord) => boolean,
  ): LogRowAnchor | undefined {
    const shift = alignmentShift(previous, head, next);
    if (shift === undefined) return undefined;
    let carried: LogRowAnchor | undefined;
    for (let index = Math.max(0, head - shift); index < next.length && index + shift < previous.length; index += 1) {
      const old = previous[index + shift]!;
      const height = this.measured.get(old);
      const isAnchor = anchor?.record === old;
      if ((height === undefined && !isAnchor) || !isSameEntry(old, next[index]!)) continue;
      if (height !== undefined && !changed(old)) this.measured.set(next[index]!, height);
      if (isAnchor) carried = { record: next[index]!, delta: anchor.delta };
    }
    return carried;
  }
}
