import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** Minimum allowed fixed or computed masonry column count. */
export const MIN_MASONRY_COLUMNS = 1;

/** Maximum allowed fixed or computed masonry column count. */
export const MAX_MASONRY_COLUMNS = 12;

/** Default minimum column width in CSS pixels when `columns` is `'auto'`. */
export const DEFAULT_MASONRY_MIN_COLUMN_WIDTH = 240;

/** Upper bound for finite layout dimensions (px) to keep arithmetic overflow-free. */
const MAX_MASONRY_DIMENSION = 1_000_000;

/** Upper bound on processed item count so huge sparse or hostile arrays cannot hang the thread. */
const MAX_MASONRY_ITEMS = 10_000;

/**
 * Column placement strategy for `<lr-masonry>`:
 * - `'balanced'` places each item into the shortest column (ties break toward the inline-start column).
 * - `'sequential'` assigns items round-robin across columns (`index % columns`) in DOM order.
 */
export type LyraMasonryPacking = 'balanced' | 'sequential';

/** Fixed column count (`1..12`) or `'auto'` to compute columns from container inline size. */
export type LyraMasonryColumns = number | 'auto';

/** @deprecated Use {@link LyraMasonryColumns}. */
export type MasonryColumns = LyraMasonryColumns;

/** Inputs to {@link computeMasonryLayout}. */
export interface LyraMasonryLayoutInput {
  /** Available container inline size in CSS pixels. */
  readonly containerWidth: number;
  /** Fixed column count (`1..12`) or `'auto'`. */
  readonly columns: LyraMasonryColumns;
  /** Minimum column width in CSS pixels when `columns` is `'auto'`. */
  readonly minColumnWidth: number;
  /** Horizontal gap between columns in CSS pixels. */
  readonly columnGap: number;
  /** Vertical gap between stacked items in the same column in CSS pixels. */
  readonly rowGap: number;
  /** Column placement strategy. */
  readonly packing: LyraMasonryPacking;
  /** Measured block-size (px) for each visible item in DOM order. */
  readonly itemHeights: readonly number[];
  /** When `true`, logical column `0` aligns to the physical right edge and columns flow right-to-left. */
  readonly rtl: boolean;
}

/** @deprecated Use {@link LyraMasonryLayoutInput}. */
export type MasonryLayoutInput = LyraMasonryLayoutInput;

/** Computed geometry for a single masonry item. */
export interface LyraMasonryItemPlacement {
  /** Zero-based index into `input.itemHeights`. */
  readonly index: number;
  /** Zero-based logical column index (`0` is inline-start). */
  readonly column: number;
  /** Physical X offset from the container's left edge in CSS pixels. */
  readonly x: number;
  /** Physical Y offset from the container's top edge in CSS pixels. */
  readonly y: number;
  /** Resolved column width in CSS pixels. */
  readonly width: number;
  /** Sanitized non-negative item height in CSS pixels. */
  readonly height: number;
}

/** Complete computed layout returned by {@link computeMasonryLayout}. */
export interface LyraMasonryLayoutResult {
  /** Resolved number of columns (`1..12`). */
  readonly columns: number;
  /** Width of each column in CSS pixels. */
  readonly columnWidth: number;
  /** Total height of the tallest column in CSS pixels (`0` when empty). */
  readonly height: number;
  /** Placements for each item in DOM order. */
  readonly items: readonly LyraMasonryItemPlacement[];
}

/** @deprecated Use {@link LyraMasonryLayoutResult}. */
export type MasonryLayoutResult = LyraMasonryLayoutResult;

/** Normalizes any attribute or property write for `columns` to `'auto'` or an integer in `1..12`. */
export function normalizeMasonryColumns(value: unknown): MasonryColumns {
  if (value == null) return 'auto';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'auto') return 'auto';
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return 'auto';
    return finiteInteger(parsed, MIN_MASONRY_COLUMNS, MIN_MASONRY_COLUMNS, MAX_MASONRY_COLUMNS);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'auto';
    return finiteInteger(value, MIN_MASONRY_COLUMNS, MIN_MASONRY_COLUMNS, MAX_MASONRY_COLUMNS);
  }
  return 'auto';
}

/** Normalizes any write for `packing` to `'balanced'` or `'sequential'`. */
export function normalizeMasonryPacking(value: unknown): LyraMasonryPacking {
  return value === 'sequential' ? 'sequential' : 'balanced';
}

/** Computes the active column count (`1..12`) from container inline size, fixed/auto setting,
 *  minimum column width, and column gap. */
export function resolveMasonryColumnCount(
  containerWidth: number,
  columns: MasonryColumns,
  minColumnWidth: number,
  columnGap: number,
): number {
  const normalized = normalizeMasonryColumns(columns);
  if (typeof normalized === 'number') return normalized;
  const safeWidth = finiteRange(containerWidth, 0, 0, MAX_MASONRY_DIMENSION);
  const safeMinWidth = finiteRange(
    minColumnWidth,
    DEFAULT_MASONRY_MIN_COLUMN_WIDTH,
    1,
    MAX_MASONRY_DIMENSION,
  );
  const safeGap = finiteRange(columnGap, 0, 0, MAX_MASONRY_DIMENSION);
  const raw = Math.floor((safeWidth + safeGap) / (safeMinWidth + safeGap));
  return finiteInteger(raw, MIN_MASONRY_COLUMNS, MIN_MASONRY_COLUMNS, MAX_MASONRY_COLUMNS);
}

/** Computes the CSS pixel width of each column for the given container width, column count, and gap. */
export function resolveMasonryColumnWidth(
  containerWidth: number,
  columnCount: number,
  columnGap: number,
): number {
  const safeWidth = finiteRange(containerWidth, 0, 0, MAX_MASONRY_DIMENSION);
  const safeColumns = finiteInteger(
    columnCount,
    MIN_MASONRY_COLUMNS,
    MIN_MASONRY_COLUMNS,
    MAX_MASONRY_COLUMNS,
  );
  const safeGap = finiteRange(columnGap, 0, 0, MAX_MASONRY_DIMENSION);
  const available = safeWidth - safeGap * (safeColumns - 1);
  return available > 0 ? available / safeColumns : 0;
}

/**
 * Pure O(N * C) masonry layout solver using flat typed column buffers.
 * Computes exact column widths, `(x, y)` coordinates (mirrored under RTL), and total block height.
 * Places at most the first 10,000 heights, so an untrusted sparse array cannot hang the page.
 */
export function computeMasonryLayout(input: MasonryLayoutInput): MasonryLayoutResult {
  return solveMasonryLayout(input, MAX_MASONRY_ITEMS);
}

/** @internal The solver without a fixed ceiling, for heights measured from real elements. */
export function solveMasonryLayout(input: MasonryLayoutInput, maxItems: number): MasonryLayoutResult {
  if (!isPlainDataRecord(input)) {
    return { columns: MIN_MASONRY_COLUMNS, columnWidth: 0, height: 0, items: [] };
  }
  const rawContainerWidth = readOwnDataValue(input, 'containerWidth');
  const rawColumns = readOwnDataValue(input, 'columns');
  const rawMinColumnWidth = readOwnDataValue(input, 'minColumnWidth');
  const rawColumnGap = readOwnDataValue(input, 'columnGap');
  const rawRowGap = readOwnDataValue(input, 'rowGap');
  const rawPacking = readOwnDataValue(input, 'packing');
  const rawRtl = readOwnDataValue(input, 'rtl');
  const rawItemHeights = readOwnDataValue(input, 'itemHeights');

  const safeWidth = finiteRange(rawContainerWidth as number, 0, 0, MAX_MASONRY_DIMENSION);
  const safeMinWidth = finiteRange(
    rawMinColumnWidth as number,
    DEFAULT_MASONRY_MIN_COLUMN_WIDTH,
    1,
    MAX_MASONRY_DIMENSION,
  );
  const safeColumnGap = finiteRange(rawColumnGap as number, 0, 0, MAX_MASONRY_DIMENSION);
  const safeRowGap = finiteRange(rawRowGap as number, 0, 0, MAX_MASONRY_DIMENSION);
  const packing = normalizeMasonryPacking(rawPacking);
  const rtl = rawRtl === true;

  const columns = resolveMasonryColumnCount(
    safeWidth,
    rawColumns as MasonryColumns,
    safeMinWidth,
    safeColumnGap,
  );
  const columnWidth = resolveMasonryColumnWidth(safeWidth, columns, safeColumnGap);
  const rawCount = isRuntimeArray(rawItemHeights) ? readOwnArrayLength(rawItemHeights) : undefined;
  const count = rawCount === undefined ? 0 : Math.min(rawCount, maxItems);

  if (count === 0) {
    return { columns, columnWidth, height: 0, items: [] };
  }

  const columnHeights = new Float64Array(columns);
  const columnCounts = new Uint32Array(columns);
  const stride = columnWidth + safeColumnGap;
  const items = new Array<LyraMasonryItemPlacement>(count);

  for (let index = 0; index < count; index += 1) {
    const descriptor = getOwnDataDescriptor(rawItemHeights as object, String(index));
    const rawHeight =
      descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
        ? 0
        : descriptor.value;
    const height = finiteRange(rawHeight as number, 0, 0, MAX_MASONRY_DIMENSION);

    let column = 0;
    if (packing === 'sequential') {
      column = index % columns;
    } else {
      let shortest = columnHeights[0]!;
      for (let candidate = 1; candidate < columns; candidate += 1) {
        const candidateHeight = columnHeights[candidate]!;
        if (candidateHeight < shortest) {
          shortest = candidateHeight;
          column = candidate;
        }
      }
    }

    const y = columnCounts[column]! > 0 ? columnHeights[column]! + safeRowGap : 0;
    columnHeights[column] = y + height;
    columnCounts[column] = columnCounts[column]! + 1;

    const x = rtl ? (columns - 1 - column) * stride : column * stride;
    items[index] = { index, column, x, y, width: columnWidth, height };
  }

  let height = 0;
  for (let column = 0; column < columns; column += 1) {
    const candidate = columnHeights[column]!;
    if (candidate > height) height = candidate;
  }

  return { columns, columnWidth, height, items };
}
