import { DAY_MS, dayToIso } from '../../../internal/calendar-event-time.js';
import { minimumSpan, snapWall, stepWall } from './gantt-layout.js';
import type { GanttNode, GanttResourceRow, GanttRow, LyraGanttTask, Placement, PlacementPreview } from './gantt-model.js';
import type { GanttLocalizeFn, GanttScale } from './gantt-render.js';
import { clampWall, progressPercent, rangeText } from './gantt-timeline.js';
import { unitMs } from '../../../internal/time-scale.js';

export type GanttChangeKind = 'move' | 'resize' | 'progress';

export interface GanttProposal extends PlacementPreview {
  readonly kind: GanttChangeKind;
  readonly edge?: 'start' | 'end';
  /** Keyboard pick-up rather than a pointer drag. */
  readonly grabbed?: boolean;
}

export interface GanttGesture {
  readonly pointerId: number;
  readonly node: GanttNode;
  readonly handle: 'move' | 'start' | 'end' | 'progress';
  readonly x: number;
  readonly y: number;
  readonly scrollLeft: number;
  readonly unitPx: number;
  readonly barPx: number;
  readonly element: HTMLElement;
  moved: boolean;
  lastX: number;
  lastY: number;
}

export interface GanttDragInput {
  readonly handle: 'move' | 'start' | 'end' | 'progress';
  readonly dx: number;
  readonly unitPx: number;
  readonly barPx: number;
  readonly scale: GanttScale;
  readonly firstDay: number;
  readonly view: 'tasks' | 'resources';
  readonly node: GanttNode;
  readonly base: Placement;
  readonly targetResourceId: string | undefined;
}

export interface GanttDragResult {
  readonly kind: GanttChangeKind;
  readonly edge?: 'start' | 'end';
  readonly placement: Placement;
}

/** Computes the snapped preview placement for an active pointer drag gesture. */
export function computeGanttDragPlacement(input: GanttDragInput): GanttDragResult {
  const { handle, dx, unitPx, barPx, scale, firstDay, view, node, base, targetResourceId } = input;
  const delta = (dx / unitPx) * unitMs(scale);
  const min = minimumSpan(scale, node.allDay);
  switch (handle) {
    case 'start':
      return {
        kind: 'resize',
        edge: 'start',
        placement: {
          ...base,
          start: clampWall(Math.min(snapWall(base.start + delta, scale, node.allDay, firstDay), base.end - min), base.start),
        },
      };
    case 'end':
      return {
        kind: 'resize',
        edge: 'end',
        placement: {
          ...base,
          end: clampWall(Math.max(snapWall(base.end + delta, scale, node.allDay, firstDay), base.start + min), base.end),
        },
      };
    case 'progress':
      return {
        kind: 'progress',
        placement: {
          ...base,
          progress: Math.min(1, Math.max(0, Math.round((base.progress + dx / Math.max(1, barPx)) * 100) / 100)),
        },
      };
    default: {
      const duration = base.end - base.start;
      const start = clampWall(snapWall(base.start + delta, scale, node.allDay, firstDay), base.start);
      const end = clampWall(start + duration, base.end);
      let placement: Placement = { ...base, start, end: end >= start ? end : start };
      if (view === 'resources') {
        placement = { ...placement, resourceId: targetResourceId ?? base.resourceId };
      }
      return { kind: 'move', placement };
    }
  }
}

export interface GanttGrabbedStepInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly isRtl: boolean;
  readonly scale: GanttScale;
  readonly firstDay: number;
  readonly view: 'tasks' | 'resources';
  readonly node: GanttNode;
  readonly placement: Placement;
  readonly resourceRows: readonly GanttResourceRow[];
}

export type GanttGrabbedStepResult =
  | { readonly handled: false }
  | {
    readonly handled: true;
    readonly placement: Placement;
    readonly announce: 'task' | 'progress' | 'resource' | 'none';
    readonly resourceName?: string;
    readonly reassignedRow?: number;
  };

/** Computes the next placement for one keyboard step while a bar is picked up. */
export function stepGanttGrabbedPlacement(input: GanttGrabbedStepInput): GanttGrabbedStepResult {
  const { key, shiftKey, isRtl, scale, firstDay, view, node, placement, resourceRows } = input;
  const summary = node.children.length > 0;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const step = (key === 'ArrowRight') !== isRtl ? 1 : -1;
      if (shiftKey) {
        if (summary || node.milestone) return { handled: true, placement, announce: 'none' };
        const stepped = stepWall(placement.end, scale, node.allDay, step, firstDay);
        const end = clampWall(Math.max(stepped, placement.start + minimumSpan(scale, node.allDay)), placement.end);
        return { handled: true, placement: { ...placement, end }, announce: 'task' };
      }
      const duration = placement.end - placement.start;
      const start = clampWall(stepWall(placement.start, scale, node.allDay, step, firstDay), placement.start);
      const end = clampWall(start + duration, placement.end);
      return {
        handled: true,
        placement: { ...placement, start, end: end >= start ? end : start },
        announce: 'task',
      };
    }
    case 'ArrowUp':
    case 'ArrowDown': {
      const step = key === 'ArrowUp' ? 1 : -1;
      if (shiftKey) {
        if (summary || node.milestone) return { handled: true, placement, announce: 'none' };
        const progress = Math.min(1, Math.max(0, Math.round((placement.progress + step * 0.1) * 10) / 10));
        return { handled: true, placement: { ...placement, progress }, announce: 'progress' };
      }
      if (view === 'resources') {
        let index = placement.resourceId === undefined ? -1 : resourceRows.findIndex(row => row.id === placement.resourceId);
        if (index < 0) index = resourceRows.findIndex(row => row.id === undefined);
        if (index < 0) return { handled: true, placement, announce: 'none' };
        const targetIndex = index - step;
        const target = resourceRows[targetIndex];
        if (!target || target.id === undefined) return { handled: true, placement, announce: 'none' };
        return {
          handled: true,
          placement: { ...placement, resourceId: target.id },
          announce: 'resource',
          resourceName: target.name,
          reassignedRow: targetIndex,
        };
      }
      return { handled: true, placement, announce: 'none' };
    }
    default:
      return { handled: false };
  }
}

/** Finds the resource row id positioned at `offsetY` inside the rows container, or undefined. */
export function resourceIdAtOffset(
  rows: readonly GanttResourceRow[],
  offsetY: number,
  rowPx: number,
): string | undefined {
  let top = 0;
  for (const row of rows) {
    top += row.lanes * rowPx;
    if (offsetY < top) return row.id;
  }
  return undefined;
}

/** Resolves the next bar in a resource cell for horizontal or cross-lane arrow navigation. */
export function resolveGanttCellBarMove(
  bars: readonly { readonly node: GanttNode; readonly lane: number }[],
  currentIndex: number,
  key: string,
  isRtl: boolean,
  placementOf: (node: GanttNode) => Placement,
): { readonly node: GanttNode; readonly lane: number } | undefined {
  const current = bars[currentIndex];
  if (!current) return undefined;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    return bars[currentIndex + ((key === 'ArrowRight') !== isRtl ? 1 : -1)] ?? current;
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const lane = current.lane + (key === 'ArrowDown' ? 1 : -1);
    const start = placementOf(current.node).start;
    const candidates = bars.filter(entry => entry.lane === lane);
    return candidates.sort((a, b) => Math.abs(placementOf(a.node).start - start) - Math.abs(placementOf(b.node).start - start))[0] ?? current;
  }
  return undefined;
}

export interface LyraGanttMoveDetail {
  readonly task: LyraGanttTask;
  readonly start: Date;
  readonly end: Date;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  readonly resourceId?: string;
  readonly previousResourceId?: string;
  readonly startDay?: string;
  readonly endDay?: string;
}

/** @deprecated Use {@link LyraGanttMoveDetail}. */
export type GanttMoveDetail = LyraGanttMoveDetail;

export interface LyraGanttResizeDetail {
  readonly task: LyraGanttTask;
  readonly edge: 'start' | 'end';
  readonly start: Date;
  readonly end: Date;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  readonly startDay?: string;
  readonly endDay?: string;
}

/** @deprecated Use {@link LyraGanttResizeDetail}. */
export type GanttResizeDetail = LyraGanttResizeDetail;

interface GanttProgressDetail {
  readonly task: LyraGanttTask;
  readonly progress: number;
  readonly previousProgress: number;
}

export type BuiltGanttProposal =
  | {
    readonly eventName: 'lr-task-progress-request';
    readonly detail: Readonly<GanttProgressDetail>;
    readonly patch: Partial<Placement>;
    readonly message: string;
  }
  | {
    readonly eventName: 'lr-task-resize-request';
    readonly detail: Readonly<GanttResizeDetail>;
    readonly patch: Partial<Placement>;
    readonly message: string;
  }
  | {
    readonly eventName: 'lr-task-move-request';
    readonly detail: Readonly<GanttMoveDetail>;
    readonly patch: Partial<Placement>;
    readonly message: string;
  };

/** Constructs the event payload, pending patch, and announcement for one requested edit. */
export function buildGanttChangeProposal(params: {
  readonly kind: GanttChangeKind;
  readonly edge?: 'start' | 'end';
  readonly node: GanttNode;
  readonly next: Placement;
  readonly locale: string;
  readonly localize: GanttLocalizeFn;
  readonly instant: (wall: number) => Date;
  readonly resourceNames: ReadonlyMap<string, string>;
}): BuiltGanttProposal {
  const { kind, edge, node, next, locale, localize, instant, resourceNames } = params;
  const original = { start: node.start!, end: node.end!, progress: node.progress, resourceId: node.resourceId };
  if (kind === 'progress') {
    const progress = Math.round(next.progress * 100) / 100;
    return {
      eventName: 'lr-task-progress-request',
      detail: Object.freeze({ task: node.source, progress, previousProgress: original.progress }),
      patch: { progress },
      message: localize('ganttProgressChanged', { title: node.title, percent: progressPercent(locale, progress) }),
    };
  }
  const times = {
    start: instant(next.start),
    end: instant(next.end),
    previousStart: instant(original.start),
    previousEnd: instant(original.end),
    ...(node.allDay ? { startDay: dayToIso(Math.floor(next.start / DAY_MS)), endDay: dayToIso(Math.floor(next.end / DAY_MS)) } : {}),
  };
  const range = rangeText(locale, next.start, next.end, node.allDay);
  if (kind === 'resize') {
    return {
      eventName: 'lr-task-resize-request',
      detail: Object.freeze({ task: node.source, edge: edge ?? 'end', ...times }),
      patch: { start: next.start, end: next.end },
      message: localize('ganttResized', { title: node.title, range }),
    };
  }
  const reassigned = next.resourceId !== original.resourceId;
  const resourceName = reassigned
    ? (next.resourceId !== undefined ? resourceNames.get(next.resourceId) : undefined) ?? localize('ganttUnassigned')
    : '';
  return {
    eventName: 'lr-task-move-request',
    detail: Object.freeze({
      task: node.source,
      ...times,
      ...(reassigned ? { resourceId: next.resourceId, previousResourceId: original.resourceId } : {}),
    }),
    patch: { start: next.start, end: next.end, ...(reassigned ? { resourceId: next.resourceId } : {}) },
    message: reassigned
      ? localize('ganttReassigned', { title: node.title, resource: resourceName })
      : localize('ganttMoved', { title: node.title, range }),
  };
}

export type GanttGridKeyAction =
  | { readonly type: 'move'; readonly row: number; readonly col: number }
  | { readonly type: 'toggle'; readonly node: GanttNode; readonly expanded: boolean }
  | { readonly type: 'expand-siblings'; readonly parent: string | undefined }
  | { readonly type: 'zoom'; readonly direction: -1 | 1 }
  | { readonly type: 'today' }
  | { readonly type: 'enter-bar' }
  | { readonly type: 'select'; readonly node: GanttNode }
  | { readonly type: 'pickup'; readonly node: GanttNode }
  | { readonly type: 'noop-prevent' }
  | { readonly type: 'ignore' };

/** Resolves a keydown in the treegrid/grid when no bar is currently entered or grabbed. */
export function resolveGanttGridKey(params: {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly repeated: boolean;
  readonly isRtl: boolean;
  readonly view: 'tasks' | 'resources';
  readonly editable: boolean;
  readonly isTableHidden: boolean;
  readonly row: number;
  readonly col: number;
  readonly firstCol: number;
  readonly lastCol: number;
  readonly rowCount: number;
  readonly pageRows: number;
  readonly taskRow: GanttRow | undefined;
  readonly taskRowIndexById: ReadonlyMap<string, number>;
}): GanttGridKeyAction {
  const {
    key, ctrlKey, repeated, isRtl, view, editable, isTableHidden,
    firstCol, lastCol, rowCount, pageRows, taskRow, taskRowIndexById,
  } = params;
  let { row, col } = params;
  switch (key) {
    case 'ArrowDown': row = Math.min(rowCount - 1, row + 1); return { type: 'move', row, col };
    case 'ArrowUp': row = Math.max(0, row - 1); return { type: 'move', row, col };
    case 'PageDown': row = Math.min(rowCount - 1, row + pageRows); return { type: 'move', row, col };
    case 'PageUp': row = Math.max(0, row - pageRows); return { type: 'move', row, col };
    case 'Home': if (ctrlKey) row = 0; else col = firstCol; return { type: 'move', row, col };
    case 'End': if (ctrlKey) row = rowCount - 1; else col = lastCol; return { type: 'move', row, col };
    case 'ArrowLeft':
    case 'ArrowRight': {
      const forward = (key === 'ArrowRight') !== isRtl;
      if (taskRow && col === 0 && !isTableHidden && taskRow.expanded !== undefined && forward !== taskRow.expanded) {
        return { type: 'toggle', node: taskRow.node, expanded: forward };
      }
      if (taskRow && col === 0 && !isTableHidden && forward && taskRow.expanded) {
        return { type: 'move', row: Math.min(rowCount - 1, row + 1), col };
      }
      if (taskRow && col === 0 && !isTableHidden && !forward && taskRow.node.parent !== undefined) {
        return { type: 'move', row: taskRowIndexById.get(taskRow.node.parent) ?? row, col };
      }
      return { type: 'move', row, col: Math.min(lastCol, Math.max(firstCol, col + (forward ? 1 : -1))) };
    }
    case '*':
      return taskRow ? { type: 'expand-siblings', parent: taskRow.node.parent } : { type: 'noop-prevent' };
    case '+': case '=': return { type: 'zoom', direction: -1 };
    case '-': case '_': return { type: 'zoom', direction: 1 };
    case 't': case 'T': return { type: 'today' };
    case 'Enter':
    case 'F2':
      if (repeated) return { type: 'noop-prevent' };
      if (view === 'resources' && col === lastCol) return { type: 'enter-bar' };
      if (key === 'Enter' && taskRow) return { type: 'select', node: taskRow.node };
      return { type: 'noop-prevent' };
    case ' ':
      if (taskRow && col === lastCol && editable) {
        return repeated ? { type: 'noop-prevent' } : { type: 'pickup', node: taskRow.node };
      }
      return { type: 'ignore' };
    default:
      return { type: 'ignore' };
  }
}

/** Computes minimum and maximum resizable task-table widths in CSS pixels. */
export function computeGanttTableBounds(rem: number, inlineWidth: number): { readonly min: number; readonly max: number } {
  return { min: 6 * rem, max: Math.max(6 * rem, inlineWidth * 0.7) };
}

/** Resolves the next table width for one keyboard press on the splitter, or undefined if unhandled. */
export function resolveGanttSplitterKey(
  key: string,
  direction: -1 | 0 | 1,
  ignoreNav: boolean,
  currentPx: number,
  rem: number,
  bounds: { readonly min: number; readonly max: number },
): number | undefined {
  if (direction) return currentPx + direction * rem;
  if (!ignoreNav && key === 'Home') return bounds.min;
  if (!ignoreNav && key === 'End') return bounds.max;
  return undefined;
}
