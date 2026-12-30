import { layoutScale } from '../../../internal/layout-scale.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraDashboardCell } from './layout.js';
import {
  clampDashboardCandidate,
  overlapsDashboardCells,
  type DashboardSpatialIndex,
} from './layout-internal.js';

export interface CellGesture {
  kind: 'move' | 'resize';
  cell: LyraDashboardCell;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  colPitch: number;
  rowPitch: number;
  rtlFlip: number;
  wrapper: HTMLElement;
  captureTarget: HTMLElement;
  captureTried?: boolean;
  ownerWindow: Window;
  layout: readonly LyraDashboardCell[];
  spatialIndex: DashboardSpatialIndex;
  previewFrame: OwnedFrame;
  releaseListeners: () => void;
  pendingClientX?: number;
  pendingClientY?: number;
  moved?: boolean;
  current?: Pick<LyraDashboardCell, 'x' | 'y' | 'w' | 'h'>;
}

/** Column/row pixel pitch, measured once per gesture (not re-measured on every pointermove). */
export function measurePitch(
  baseEl: HTMLElement, ownerWindow: Window, columns: number, safeGap: number, safeRowHeight: number,
): { colPitch: number; rowPitch: number } {
  const rect = baseEl.getBoundingClientRect();
  const scale = layoutScale(baseEl);
  const computed = ownerWindow.getComputedStyle(baseEl);
  const contentWidth = rect.width / scale.x - finiteRange(Number.parseFloat(computed.borderLeftWidth), 0, 0)
    - finiteRange(Number.parseFloat(computed.borderRightWidth), 0, 0)
    - finiteRange(Number.parseFloat(computed.paddingLeft), 0, 0)
    - finiteRange(Number.parseFloat(computed.paddingRight), 0, 0);
  const contentHeight = rect.height / scale.y - finiteRange(Number.parseFloat(computed.borderTopWidth), 0, 0)
    - finiteRange(Number.parseFloat(computed.borderBottomWidth), 0, 0)
    - finiteRange(Number.parseFloat(computed.paddingTop), 0, 0)
    - finiteRange(Number.parseFloat(computed.paddingBottom), 0, 0);
  const resolveGap = (value: string, basis: number): number => {
    if (value === 'normal') return 0;
    const magnitude = Number.parseFloat(value);
    return finiteRange(value.endsWith('%') ? magnitude * basis / 100 : magnitude, safeGap, 0);
  };
  const columnGap = resolveGap(computed.columnGap, contentWidth);
  const rowGap = resolveGap(computed.rowGap, contentHeight);
  // Grid's resolved track list contains the used pixel widths, including CSS column overrides.
  const columnWidth = finiteRange(
    Number.parseFloat(computed.gridTemplateColumns),
    Math.max(0, (contentWidth - columnGap * (columns - 1)) / columns),
    0
  );
  const rowHeight = finiteRange(Number.parseFloat(computed.gridAutoRows), safeRowHeight, 0);
  const colPitch = (columnWidth + columnGap) * scale.x;
  const rowPitch = (rowHeight + rowGap) * scale.y;
  return {
    colPitch: colPitch > 0 ? colPitch : 1,
    rowPitch: rowPitch > 0 ? rowPitch : 1,
  };
}

// The outline needs only the first hit. Only a drop needs the ordered list of collided ids.
function collides(index: DashboardSpatialIndex, candidate: LyraDashboardCell): boolean {
  for (let column = candidate.x; column < candidate.x + candidate.w; column++) {
    for (const other of index.columnBuckets[column]!) {
      if (other.cellId !== candidate.cellId && overlapsDashboardCells(other, candidate)) return true;
    }
  }
  return false;
}

export function requestedGeometry(
  { x, y, w, h }: LyraDashboardCell, kind: CellGesture['kind'], dx: number, dy: number,
): Pick<LyraDashboardCell, 'x' | 'y' | 'w' | 'h'> {
  return kind === 'move'
    ? { x: x + dx, y: y + dy, w, h }
    : { x, y, w: w + dx, h: h + dy };
}

export function previewGesture(gesture: CellGesture, showCollisions: boolean): void {
  const { pendingClientX, pendingClientY, cell, kind, spatialIndex, wrapper } = gesture;
  if (pendingClientX === undefined || pendingClientY === undefined) return;
  gesture.pendingClientX = undefined;
  gesture.pendingClientY = undefined;
  const dx = Math.round(((pendingClientX - gesture.startClientX) * gesture.rtlFlip) / gesture.colPitch);
  const dy = Math.round((pendingClientY - gesture.startClientY) / gesture.rowPitch);
  const { cellId, x, y, w, h } = cell;
  const requested = requestedGeometry(cell, kind, dx, dy);
  // Growing at the last column can shift the leading edge. Paint and hit-test the full
  // clamped rectangle that will be submitted on release.
  const next = clampDashboardCandidate(cell, requested, spatialIndex.columns);
  wrapper.style.gridColumn = `${next.x + 1} / span ${next.w}`;
  wrapper.style.gridRow = `${next.y + 1} / span ${next.h}`;
  wrapper.toggleAttribute('data-collision', showCollisions && collides(spatialIndex, { cellId, ...next }));
  gesture.current = next;
  if (next.x !== x || next.y !== y || next.w !== w || next.h !== h) gesture.moved = true;
}
