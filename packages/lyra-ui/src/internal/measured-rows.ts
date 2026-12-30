import { MeasuredOffsetIndex } from './measured-offset-index.js';
import { offsetWindow, type RowWindow } from './row-window.js';

/** Height differences up to this are layout rounding, not a change. */
const HEIGHT_TOLERANCE_PX = 1;
/** Measurements in a row that may correct known heights, for content that is never as high as before. */
const MAX_CORRECTIONS = 10;

/** The rows after the first one with the same key. */
const repeatedKey = (key: string, repeat: number): string => `${key}\n${repeat}`;

/**
 * Offsets of the rows of a long list of which only a part is mounted: from the measured height where
 * a row was mounted, and from a typical height elsewhere. A row's height includes the gap after it.
 */
export class MeasuredRows<T> {
  readonly #index: MeasuredOffsetIndex;
  #rows: readonly T[] = [];
  #positions = new Map<string, number>();
  #heights = new Map<string, number>();
  #typical: number;
  #corrections = 0;
  #view = '';
  #window: RowWindow = { start: 0, endExclusive: 0 };

  constructor(private readonly keyOf: (row: T) => string, typical: number) {
    this.#typical = typical;
    this.#index = new MeasuredOffsetIndex(typical);
  }

  /** Follows the list; a row with a known key keeps its height, also one of several with the same key. */
  sync(rows: readonly T[]): this {
    if (rows !== this.#rows) {
      this.#rows = rows;
      this.#reindex();
    }
    return this;
  }

  #reindex(): void {
    const known = this.#heights;
    this.#heights = new Map();
    this.#positions = new Map();
    const repeats = new Map<string, number>();
    this.#index.reset(this.#rows.map((row, position) => {
      let key = this.keyOf(row);
      if (this.#positions.has(key)) {
        const repeat = (repeats.get(key) ?? 0) + 1;
        repeats.set(key, repeat);
        key = repeatedKey(key, repeat);
      }
      const height = known.get(key);
      this.#positions.set(key, position);
      if (height !== undefined) this.#heights.set(key, height);
      return height ?? this.#typical;
    }), this.#typical, true);
  }

  readonly offsetOf = (position: number): number => this.#index.offsetOf(position);

  window(top: number, viewport: number, overscan: number, pinned?: number): RowWindow {
    const view = `${top} ${viewport}`;
    if (view !== this.#view) this.#corrections = 0;
    this.#view = view;
    const index = this.#index;
    return this.#window = offsetWindow({
      count: index.length,
      total: index.total,
      indexAt: (offset) => index.indexAt(offset),
      indexBefore: (offset) => index.indexBefore(offset),
    }, top, viewport, overscan, pinned);
  }

  /** The mounted row with this key that comes after the row at `after`. */
  #mountedKey(key: string, after: number): string | undefined {
    const { start, endExclusive, pinned } = this.#window;
    let candidate = key;
    for (let repeat = 1; ; repeat += 1) {
      const position = this.#positions.get(candidate);
      if (position === undefined) return this.#positions.has(key) ? key : undefined;
      if (position > after && ((position >= start && position < endExclusive) || position === pinned)) return candidate;
      candidate = repeatedKey(key, repeat);
    }
  }

  /** Reads the mounted rows, whose key is in the data attribute `key`. Returns whether offsets changed. */
  measure(mounted: ArrayLike<HTMLElement>, key: string): boolean {
    const measured: { key: string; position: number; height: number }[] = [];
    let known = 0;
    let changed = 0;
    let held = false;
    let gap: number | undefined;
    let last = -1;
    for (let at = 0; at < mounted.length && gap === undefined; at += 1) {
      const row = mounted[at]!;
      const next = mounted[at + 1];
      if (next && row.nextElementSibling === next) gap = next.offsetTop - row.offsetTop - row.offsetHeight;
    }
    for (let at = 0; at < mounted.length; at += 1) {
      const row = mounted[at]!;
      const next = row.nextElementSibling;
      const beforeSpacer = next !== null && next !== mounted[at + 1];
      // A spacer can follow without the gap that a row would have, so it is the gap of the other rows.
      if (beforeSpacer && gap === undefined) continue;
      const height = next && !beforeSpacer ? (next as HTMLElement).offsetTop - row.offsetTop : row.offsetHeight + (next ? gap! : 0);
      const rowKey = this.#mountedKey(row.dataset[key] ?? '', last);
      if (rowKey === undefined) continue;
      const position = this.#positions.get(rowKey)!;
      last = position;
      if (height <= 0) continue;
      const before = this.#heights.get(rowKey);
      if (before !== undefined) {
        known += 1;
        if (Math.abs(before - height) <= HEIGHT_TOLERANCE_PX) continue;
        if (this.#corrections === MAX_CORRECTIONS) {
          held = true;
          continue;
        }
        changed += 1;
      }
      measured.push({ key: rowKey, position, height });
    }
    if (changed) this.#corrections += 1;
    else if (!measured.length && !held) this.#corrections = 0;
    if (!measured.length) return false;
    // Another width, size or renderer changes the rows that are not mounted too.
    if (this.#heights.size === 0 || changed * 2 > known) {
      const individual = this.#heights.size > 0;
      const before = this.#typical;
      this.#heights.clear();
      const heights = measured.map(({ height }) => height).sort((a, b) => a - b);
      this.#typical = heights[heights.length >>> 1]!;
      this.#reindex();
      changed = individual || Math.abs(this.#typical - before) > HEIGHT_TOLERANCE_PX ? 1 : 0;
    }
    for (const { key: rowKey, position, height } of measured) {
      this.#heights.set(rowKey, height);
      if (Math.abs(this.#index.heightAt(position) - height) <= HEIGHT_TOLERANCE_PX) continue;
      this.#index.set(position, height);
      changed = 1;
    }
    return changed > 0;
  }
}
