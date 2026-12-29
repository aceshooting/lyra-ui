import { DAY_MS, MINUTE_MS } from '../../../internal/calendar-event-time.js';
import { addWall, floorWall, unitMs, type TimeScaleUnit } from './time-scale.js';
import type { GanttDependencyType } from './gantt-model.js';

/** Reads an element's untransformed CSS inline size in layout pixels (`0` when not rendered). */
export function readUntransformedInlineSize(element: HTMLElement | null): number {
  if (!element) return 0;
  const offsetWidth = element.offsetWidth;
  if (offsetWidth === 0 && element.getBoundingClientRect().width === 0) return 0;
  const view = element.ownerDocument.defaultView;
  if (view) {
    const computed = parseFloat(view.getComputedStyle(element).inlineSize);
    if (Number.isFinite(computed) && computed > 0) return computed;
  }
  return offsetWidth;
}

/** Reads an element's untransformed content inline size, the box container queries respond to. */
export function readContentInlineSize(element: HTMLElement): number {
  const style = (element.ownerDocument.defaultView ?? globalThis).getComputedStyle(element);
  const size = parseFloat(style.inlineSize);
  if (!Number.isFinite(size)) return element.clientWidth || element.offsetWidth;
  if (style.boxSizing !== 'border-box') return size;
  const edges = [style.paddingInlineStart, style.paddingInlineEnd, style.borderInlineStartWidth, style.borderInlineEndWidth];
  return Math.max(0, edges.reduce((rest, edge) => rest - (parseFloat(edge) || 0), size));
}

export interface GanttResizeTrackerState {
  observedInline?: number;
  observedBlock?: number;
  cachedRootFontSize: number;
}

/** Updates tracked host/rem sizes from a ResizeObserver batch and reports whether layout measurement is needed. */
export function processGanttResizeEntries(
  entries: readonly ResizeObserverEntry[],
  host: Element,
  remProbe: Element | undefined,
  state: GanttResizeTrackerState,
  viewport: { readonly unitPx: number; readonly hostInline: number; readonly remPx: number },
  readRootFontSize: () => number,
): boolean {
  let changed = !viewport.unitPx;
  for (const entry of entries) {
    if (entry.target === host) {
      const inline = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      const block = entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      const hadInitial = state.observedInline !== undefined;
      const inlineChanged = !hadInitial
        ? Math.abs(inline - viewport.hostInline) > 0.5
        : Math.abs(inline - state.observedInline!) > 0.5;
      const blockChanged =
        hadInitial && state.observedBlock !== undefined && Math.abs(block - state.observedBlock) > 0.5;
      state.observedInline = inline;
      state.observedBlock = block;
      if (inlineChanged || blockChanged) changed = true;
    } else if (entry.target === remProbe) {
      const measured = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      const nextRem = measured > 0 ? measured : readRootFontSize();
      if (nextRem !== state.cachedRootFontSize) {
        state.cachedRootFontSize = nextRem;
        if (nextRem !== viewport.remPx) changed = true;
      }
    }
  }
  return changed;
}

/** Visual-to-layout scale ratio along each axis, undoing CSS transforms on ancestors. */
export function visualScaleOf(element: HTMLElement | null): { readonly x: number; readonly y: number } {
  if (!element) return { x: 1, y: 1 };
  const rect = element.getBoundingClientRect();
  const x = element.offsetWidth > 0 && rect.width > 0 ? rect.width / element.offsetWidth : 1;
  const y = element.offsetHeight > 0 && rect.height > 0 ? rect.height / element.offsetHeight : 1;
  return {
    x: Number.isFinite(x) && x > 0 ? x : 1,
    y: Number.isFinite(y) && y > 0 ? y : 1,
  };
}

/** A point in chart coordinates: `x` in scale units from the range start, `y` in rows. */
export interface GanttPoint {
  readonly x: number;
  readonly y: number;
}

export type GanttEdgeSide = 'start' | 'end';

/** Position of a wall time in units of the scale, from the range origin. */
export function unitOffset(wall: number, origin: number, scale: TimeScaleUnit): number {
  return (wall - origin) / unitMs(scale);
}

/** Fixed snap length of a scale (a year scale snaps to calendar months instead). Day tasks never
 *  snap finer than a day. */
function snapMs(scale: TimeScaleUnit, allDay: boolean): number {
  const step = scale === 'hour' ? 15 * MINUTE_MS : scale === 'day' ? 60 * MINUTE_MS : scale === 'quarter' ? 7 * DAY_MS : DAY_MS;
  return allDay ? Math.max(step, DAY_MS) : step;
}

/** The snap boundary nearest a wall time; quarter scale anchors weeks to `firstDay` (0 = Sunday). */
export function snapWall(wall: number, scale: TimeScaleUnit, allDay: boolean, firstDay = 0): number {
  if (scale === 'year') {
    const floor = floorWall(wall, 'month', 0);
    const next = addWall(floor, 'month', 1);
    return wall - floor < next - wall ? floor : next;
  }
  if (scale === 'quarter') {
    const floor = floorWall(wall, 'week', firstDay);
    const next = addWall(floor, 'week', 1);
    return wall - floor < next - wall ? floor : next;
  }
  const step = snapMs(scale, allDay);
  return Math.round(wall / step) * step;
}

/** A wall time snapped, then moved by `count` snap units. */
export function stepWall(wall: number, scale: TimeScaleUnit, allDay: boolean, count: number, firstDay = 0): number {
  const snapped = snapWall(wall, scale, allDay, firstDay);
  if (scale === 'year') return addWall(snapped, 'month', count);
  if (scale === 'quarter') return addWall(snapped, 'week', count);
  return snapped + count * snapMs(scale, allDay);
}

/** The smallest span a resize keeps. */
export function minimumSpan(scale: TimeScaleUnit, allDay: boolean): number {
  return scale === 'year' ? 28 * DAY_MS : snapMs(scale, allDay);
}

/** Which bar edges a dependency leaves and enters. */
export function dependencySides(type: GanttDependencyType): readonly [GanttEdgeSide, GanttEdgeSide] {
  switch (type) {
    case 'start-to-start': return ['start', 'start'];
    case 'finish-to-finish': return ['end', 'end'];
    case 'start-to-finish': return ['start', 'end'];
    default: return ['end', 'start'];
  }
}

/**
 * An orthogonal connector from one bar edge to another: a stub out of the `from` edge, a
 * vertical run in the row gap above or below the target row, and a stub into the `to` edge. In
 * RTL, x is mirrored across `width` (the chart's unit count), so the route is the LTR route's
 * mirror image.
 */
export function routeDependency(
  from: GanttPoint, fromSide: GanttEdgeSide,
  to: GanttPoint, toSide: GanttEdgeSide,
  options: { readonly rtl: boolean; readonly width: number; readonly stub?: number },
): GanttPoint[] {
  const stub = options.stub ?? 0.5;
  const out = from.x + (fromSide === 'end' ? stub : -stub);
  const into = to.x + (toSide === 'start' ? -stub : stub);
  const gap = to.y === from.y ? to.y : to.y > from.y ? to.y - 0.5 : to.y + 0.5;
  const raw: GanttPoint[] = [from, { x: out, y: from.y }, { x: out, y: gap }, { x: into, y: gap }, { x: into, y: to.y }, to];
  const points = raw.filter((point, index) => index === 0 || point.x !== raw[index - 1]!.x || point.y !== raw[index - 1]!.y);
  return options.rtl ? points.map(point => ({ x: options.width - point.x, y: point.y })) : points;
}

/** Inline scroll offset from the inline start, positive in both directions. */
export function inlineScrollOf(body: HTMLElement): number {
  return Math.abs(body.scrollLeft);
}
