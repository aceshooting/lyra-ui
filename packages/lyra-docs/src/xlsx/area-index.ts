import type { Area } from './address.js';

const rowBits = 17, columnBits = 10;
/** The rows and columns an index can hold; both are at least the session's hard ceilings. */
const INDEX_ROWS = 1 << rowBits;
export const INDEX_COLUMNS = 1 << columnBits;
const columnNodes = INDEX_COLUMNS * 2;
/** Buckets one area may use; a larger cover is replaced by a coarser one. */
const maxBuckets = 64;

interface Bucket { readonly ids: number[]; run: number }

/**
 * Finds the areas that contain a cell. An area is stored under a few power-of-two blocks that cover it
 * exactly, so a lookup reads at most one bucket per pair of block sizes in use, however many areas
 * there are. That keeps many overlapping or very large areas from making a walk quadratic.
 */
export class AreaIndex {
  private readonly buckets = new Map<number, Bucket>();
  private readonly levels: { readonly row: number; readonly column: number }[] = [];
  private readonly knownLevels = new Set<number>();
  /** Bucket entries written, a measure of the memory in use. */
  entries = 0;

  /**
   * Adds an area, cut to the index. With `coarse`, an area that needs too many blocks is stored as a slightly
   * wider one, which suits a caller that may treat more cells as covered but never fewer.
   */
  add(area: Area, id: number, coarse = false): void {
    if (area.startRow >= INDEX_ROWS || area.startColumn >= INDEX_COLUMNS) return;
    const rows = blocks(area.startRow, Math.min(area.endRow, INDEX_ROWS - 1), INDEX_ROWS);
    let columns = blocks(area.startColumn, Math.min(area.endColumn, INDEX_COLUMNS - 1), INDEX_COLUMNS);
    if (coarse && rows.length * columns.length > maxBuckets) {
      columns = [enclosing(area.startColumn, Math.min(area.endColumn, INDEX_COLUMNS - 1), INDEX_COLUMNS)];
    }
    for (const row of rows) for (const column of columns) {
      const key = row * columnNodes + column, bucket = this.buckets.get(key);
      this.entries++;
      if (bucket) { bucket.ids.push(id); continue; }
      this.buckets.set(key, { ids: [id], run: 0 });
      const rowLevel = rowBits - depthOf(row), columnLevel = columnBits - depthOf(column), level = rowLevel * 32 + columnLevel;
      if (!this.knownLevels.has(level)) { this.knownLevels.add(level); this.levels.push({ row: rowLevel, column: columnLevel }); }
    }
  }
  /** The first id added whose area contains the cell, or -1. */
  first(row: number, column: number): number {
    let found = -1;
    for (const level of this.levels) {
      const bucket = this.bucket(level, row, column);
      if (bucket && (found < 0 || bucket.ids[0]! < found)) found = bucket.ids[0]!;
    }
    return found;
  }
  /**
   * Visits the ids of areas that contain the cell, passing over every bucket already visited in this run. A run is
   * a positive number the caller increases, so one walk over many cells reads each stored entry at most once.
   */
  visit(row: number, column: number, run: number, visitor: (id: number) => void): void {
    for (const level of this.levels) {
      const bucket = this.bucket(level, row, column);
      if (!bucket || bucket.run === run) continue;
      bucket.run = run;
      for (const id of bucket.ids) visitor(id);
    }
  }
  private bucket(level: { readonly row: number; readonly column: number }, row: number, column: number): Bucket | undefined {
    return this.buckets.get(((row + INDEX_ROWS) >> level.row) * columnNodes + ((column + INDEX_COLUMNS) >> level.column));
  }
}

const depthOf = (node: number): number => 31 - Math.clz32(node);
/** Power-of-two blocks that together are exactly `first`..`last`, as nodes of a complete binary tree. */
function blocks(first: number, last: number, size: number): number[] {
  const nodes: number[] = [];
  for (let low = first + size, high = last + size + 1; low < high; low >>= 1, high >>= 1) {
    if (low & 1) nodes.push(low++);
    if (high & 1) nodes.push(--high);
  }
  return nodes;
}
/** The smallest single block around `first`..`last`. */
function enclosing(first: number, last: number, size: number): number {
  let low = first + size, high = last + size;
  while (low !== high) { low >>= 1; high >>= 1; }
  return low;
}
