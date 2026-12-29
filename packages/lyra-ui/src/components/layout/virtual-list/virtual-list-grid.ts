import { finiteAdd, finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { DEFAULT_ROW_ESTIMATE_PX } from './virtual-list-measurements.js';
import { MAX_COLUMNS } from './virtual-list-options.js';
import type { LyraVirtualListRowHeight } from './virtual-list-types.js';

interface GridOptions {
  readonly columns: number | 'auto';
  readonly minCellWidth: number;
  readonly cellGap: number;
}

export interface GridLayout {
  /** 0 when the list is not a gallery. */
  readonly columns: number;
  readonly gap: number;
  /** The gap between two columns, which cannot take more than the width. */
  readonly inlineGap: number;
}

export function gridLayout(options: GridOptions, width: number, allowed: boolean): GridLayout {
  const gap = Math.max(0, finiteNumber(options.cellGap, 0));
  const requested =
    options.columns === 'auto'
      ? finiteAdd(width, gap) / finiteAdd(Math.max(1, finiteNumber(options.minCellWidth, 160)), gap)
      : options.columns;
  const count = finiteInteger(requested, 1, 1, MAX_COLUMNS);
  const columns = allowed && (count > 1 || options.columns === 'auto') ? count : 0;
  return { columns, gap, inlineGap: columns > 1 ? Math.min(gap, width / (columns - 1)) : 0 };
}

/** The height that every row has, or `null` when the rows are measured. */
export function fixedRowHeight(
  rowHeight: LyraVirtualListRowHeight, grid: GridLayout, width: number, aspectRatio: number,
): number | null {
  if (rowHeight !== 'auto') return rowHeight;
  return grid.columns > 0 ? gridCellHeight(grid, width, aspectRatio) : null;
}

function gridCellHeight({ columns, inlineGap }: GridLayout, width: number, aspectRatio: number): number {
  const ratio = finiteNumber(aspectRatio, 1);
  const cellWidth = width > 0 ? Math.max(0, width - (columns - 1) * inlineGap) / columns : DEFAULT_ROW_ESTIMATE_PX;
  return Math.max(1, finiteNumber(ratio > 0 ? cellWidth / ratio : cellWidth, DEFAULT_ROW_ESTIMATE_PX));
}

export function gridCellPlace(index: number, columns: number, inlineGap: number): Record<string, string> {
  const column = index % columns;
  return {
    inlineSize: `calc(${100 / columns}% - ${inlineGap * ((columns - 1) / columns)}px)`,
    insetInlineStart: `calc(${(column * 100) / columns}% + ${inlineGap * (column / columns)}px)`,
  };
}
