import { html, nothing, svg, type TemplateResult } from 'lit';
import { dateTimeFormat, localeWeekend } from '../../../internal/calendar-core.js';
import { DAY_MS, dayOfWeek, parseEventTime, wallOf, type ZoneOffset } from '../../../internal/calendar-event-time.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { RowWindow } from '../../../internal/row-window.js';
import { styleMap } from '../../../internal/style-map.js';
import { addWall, floorWall, unitMs, wallTicks, type TimeScaleUnit } from '../../../internal/time-scale.js';
import { dependencySides, routeDependency, unitOffset } from './gantt-layout.js';
import {
  dependencyConflict, displayPlacement, isValidWall, MAX_WALL_MS,
  type GanttEdge, type GanttModel, type GanttNode, type IndexedTaskRows, type Placement, type PlacementPreview,
} from './gantt-model.js';

export interface GanttTimeline {
  readonly origin: number;
  readonly end: number;
  readonly units: number;
  readonly scale: TimeScaleUnit;
  readonly firstDay: number;
}

interface WallSpan {
  readonly from: number;
  readonly to: number;
}

export const clampWall = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.min(MAX_WALL_MS, Math.max(-MAX_WALL_MS, value)) : fallback;

/** Carries a proposed placement over to a refreshed record: the user's change is kept, the rest follows the data. */
export function rebasePlacement(proposed: Placement, from: Placement, to: Placement, minimum: number): Placement {
  const moved = proposed.start - from.start;
  const stretched = proposed.end - from.end;
  let start = clampWall(to.start + moved, to.start);
  let end = clampWall(to.end + stretched, to.end);
  // A resized edge stops at the smallest span of the refreshed task.
  if (moved !== stretched && moved) start = Math.min(start, end - minimum);
  else if (moved !== stretched) end = Math.max(end, start + minimum);
  return {
    start, end,
    progress: proposed.progress === from.progress ? to.progress : proposed.progress,
    resourceId: proposed.resourceId === from.resourceId ? to.resourceId : proposed.resourceId,
  };
}

function parseWall(value: string, offset: ZoneOffset): number | undefined {
  const time = parseEventTime(String(value ?? ''), offset);
  if (!time) return undefined;
  const wall = time.kind === 'day' ? time.day * DAY_MS : wallOf(time.instant, offset);
  return isValidWall(wall) ? wall : undefined;
}

/** The shown span in wall ms: explicit bounds, else one unit before and two units after the floored task span. */
export function ganttTimeline(
  model: GanttModel,
  unit: TimeScaleUnit,
  first: number,
  rangeStart: string,
  rangeEnd: string,
  now: number | undefined,
  offset: ZoneOffset,
): GanttTimeline {
  let origin = parseWall(rangeStart, offset);
  let end = parseWall(rangeEnd, offset);
  if (origin !== undefined && end !== undefined && end <= origin) origin = end = undefined;
  const nowWall = now !== undefined ? wallOf(now, offset) : 0;
  const fallback = isValidWall(nowWall) ? nowWall : 0;
  const safeAdd = (base: number, count: number): number => {
    const floored = floorWall(base, unit, first);
    const anchor = isValidWall(floored) ? floored : clampWall(base, fallback);
    const moved = addWall(anchor, unit, count);
    return isValidWall(moved) ? moved : clampWall(moved, count < 0 ? -MAX_WALL_MS : MAX_WALL_MS);
  };
  origin ??= safeAdd(model.min ?? end ?? fallback, -1);
  end ??= safeAdd(model.max ?? model.min ?? origin, 2);
  if (!isValidWall(origin)) origin = clampWall(origin, fallback);
  if (!isValidWall(end)) end = clampWall(end, origin);
  if (end <= origin) {
    const extended = addWall(origin, unit, 1);
    end = isValidWall(extended) && extended > origin ? extended : Math.min(MAX_WALL_MS, origin + unitMs(unit));
    if (end <= origin) origin = Math.max(-MAX_WALL_MS, end - unitMs(unit));
  }
  return { origin, end, units: Math.max(1, (end - origin) / unitMs(unit)), scale: unit, firstDay: first };
}

/** Visible wall span of the chart. */
export function visibleSpan(
  { origin, end, scale }: GanttTimeline, width: number, scrollLeft: number, unitPx: number,
): WallSpan {
  const unit = unitMs(scale);
  const chart = Math.max(0, width);
  const from = origin + (scrollLeft / unitPx) * unit;
  const to = chart > 0 ? from + (chart / unitPx) * unit : end;
  return { from: Math.max(origin, from), to: Math.min(end, to) };
}

/** The rendered time span: the visible span plus one viewport on each side (estimated before measurement). */
export function renderedSpan(
  { origin, end, scale }: GanttTimeline, width: number, scrollLeft: number, unitPx: number,
): WallSpan {
  const unit = unitMs(scale);
  const chartUnits = (Math.max(0, width) || 60 * unitPx) / unitPx;
  const first = scrollLeft / unitPx;
  return { from: Math.max(origin, origin + (first - chartUnits) * unit), to: Math.min(end, origin + (first + 2 * chartUnits) * unit) };
}

const FORMAT_CACHE_LIMIT = 512;
const formattedDateCache = new WeakMap<Intl.DateTimeFormat, Map<number, string>>();
const formattedRangeCache = new WeakMap<Intl.DateTimeFormat, Map<string, string>>();

function wallFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return dateTimeFormat(locale, { ...options, timeZone: 'UTC' });
}

function safeFormatDate(format: Intl.DateTimeFormat, wall: number): string {
  if (!isValidWall(wall)) return '';
  let cache = formattedDateCache.get(format);
  const hit = cache?.get(wall);
  if (hit !== undefined) return hit;
  let value: string;
  try { value = format.format(new Date(wall)); } catch { value = ''; }
  if (!cache) {
    cache = new Map();
    formattedDateCache.set(format, cache);
  } else if (cache.size >= FORMAT_CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(wall, value);
  return value;
}

function safeFormatRange(format: Intl.DateTimeFormat, start: number, end: number): string {
  if (!isValidWall(start)) return '';
  if (!isValidWall(end)) return safeFormatDate(format, start);
  const [from, to] = start <= end ? [start, end] : [end, start];
  const key = `${from}:${to}`;
  let cache = formattedRangeCache.get(format);
  const hit = cache?.get(key);
  if (hit !== undefined) return hit;
  let value: string;
  try {
    value = format.formatRange(new Date(from), new Date(to)).replace(/\p{Zs}/gu, ' ');
  } catch {
    value = safeFormatDate(format, from);
  }
  if (!cache) {
    cache = new Map();
    formattedRangeCache.set(format, cache);
  } else if (cache.size >= FORMAT_CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(key, value);
  return value;
}

/** Wall times format as UTC so the shown fields are exactly the wall-clock fields. */
export function wallText(locale: string, wall: number, allDay: boolean): string {
  return safeFormatDate(
    wallFormat(locale, allDay ? { year: 'numeric', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    wall,
  );
}

export function rangeText(locale: string, start: number, end: number, allDay: boolean): string {
  const last = allDay ? Math.max(start, end - DAY_MS) : end;
  const format = wallFormat(locale, allDay ? { year: 'numeric', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return safeFormatRange(format, start, last);
}

export function progressPercent(locale: string, value: number): string {
  return getNumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(value);
}

export function durationText(locale: string, node: GanttNode, placement: Placement): string {
  if (node.start === undefined) return '';
  const span = Math.max(0, placement.end - placement.start);
  const days = span % DAY_MS === 0 || node.allDay;
  return getNumberFormat(locale, { style: 'unit', unit: days ? 'day' : 'hour', unitDisplay: 'short', maximumFractionDigits: 1 })
    .format(span / (days ? DAY_MS : 3_600_000));
}

export function timescaleText(locale: string, { origin, end }: GanttTimeline): string {
  return safeFormatRange(wallFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }), origin, Math.max(origin, end - 1));
}

function tickLabel(locale: string, start: number, end: number, unit: TimeScaleUnit, major: boolean): string {
  switch (unit) {
    case 'hour': return safeFormatDate(wallFormat(locale, { hour: 'numeric' }), start);
    case 'day': return safeFormatDate(wallFormat(locale, major ? { weekday: 'short', month: 'short', day: 'numeric' } : { day: 'numeric' }), start);
    case 'week': return safeFormatDate(wallFormat(locale, { month: 'short', day: 'numeric' }), start);
    case 'month': return safeFormatDate(wallFormat(locale, major ? { month: 'long', year: 'numeric' } : { month: 'short' }), start);
    case 'quarter': return safeFormatRange(wallFormat(locale, { month: 'short' }), start, Math.max(start, end - DAY_MS));
    default: return safeFormatDate(wallFormat(locale, { year: 'numeric' }), start);
  }
}

export function renderTicks(
  { origin, end, scale, firstDay }: GanttTimeline,
  span: WallSpan,
  unit: TimeScaleUnit,
  major: boolean,
  locale: string,
): TemplateResult[] {
  const result: TemplateResult[] = [];
  for (const tick of wallTicks(span.from, span.to, unit, firstDay, 400)) {
    const tickStart = Math.max(tick.start, origin);
    const tickEnd = Math.min(tick.end, end);
    if (tickEnd <= tickStart) continue;
    result.push(html`<span part="tick" style=${styleMap({
      '--_lr-gantt-at': String(unitOffset(tickStart, origin, scale)),
      '--_lr-gantt-length': String(unitOffset(tickEnd, tickStart, scale)),
    })}>${tickLabel(locale, tick.start, tick.end, unit, major)}</span>`);
  }
  return result;
}

export function renderShading(
  { origin, end, scale }: GanttTimeline, span: WallSpan, locale: string, withoutNonWorkingDays: boolean,
): TemplateResult[] {
  if (withoutNonWorkingDays || !['hour', 'day', 'week'].includes(scale)) return [];
  const weekend = localeWeekend(locale);
  const result: TemplateResult[] = [];
  for (let day = Math.floor(span.from / DAY_MS); day * DAY_MS < span.to && result.length < 400; day += 1) {
    if (!weekend.includes(dayOfWeek(day))) continue;
    const start = Math.max(day * DAY_MS, origin);
    const finish = Math.min((day + 1) * DAY_MS, end);
    if (finish <= start) continue;
    result.push(html`<span part="non-working" aria-hidden="true" style=${styleMap({
      '--_lr-gantt-at': String(unitOffset(start, origin, scale)),
      '--_lr-gantt-length': String(unitOffset(finish, start, scale)),
    })}></span>`);
  }
  return result;
}

/** Draw each dependency touching the row window once, including endpoints beyond the window. */
export function renderDependencies(
  { origin, units, scale }: GanttTimeline,
  { start: first, endExclusive: last }: RowWindow,
  { rows, indexById: visibleRows }: IndexedTaskRows,
  byTask: ReadonlyMap<string, readonly GanttEdge[]>,
  pending: ReadonlyMap<string, Placement>,
  preview?: PlacementPreview,
): TemplateResult | typeof nothing {
  // Routed left to right; the layer is mirrored in CSS under RTL, so a server render that cannot
  // know the direction still matches the client.
  const height = last - first;
  const seen = new Set<GanttEdge>();
  const paths: TemplateResult[] = [];
  for (let at = first; at < last; at += 1) {
    const list = byTask.get(rows[at]!.node.id);
    if (!list) continue;
    for (const edge of list) {
      if (seen.has(edge)) continue;
      seen.add(edge);
      const fromRow = visibleRows.get(edge.from);
      const toRow = visibleRows.get(edge.to);
      if (fromRow === undefined || toRow === undefined) continue;
      const from = rows[fromRow]!.node;
      const to = rows[toRow]!.node;
      if (from.start === undefined || to.start === undefined) continue;
      const [fromSide, toSide] = dependencySides(edge.type);
      const a = displayPlacement(from, pending, preview);
      const b = displayPlacement(to, pending, preview);
      const anchor = (placement: Placement, side: 'start' | 'end', row: number) => ({
        x: unitOffset(side === 'start' ? placement.start : placement.end, origin, scale), y: row - first + 0.5,
      });
      const points = routeDependency(anchor(a, fromSide, fromRow), fromSide, anchor(b, toSide, toRow), toSide, { rtl: false, width: units });
      const conflict = dependencyConflict(edge.type, a, b);
      const x = (value: number) => `${(value / units) * 100}%`;
      const y = (value: number) => `${(Math.min(Math.max(value, -0.5), height + 0.5) / height) * 100}%`;
      paths.push(svg`<g part=${conflict ? 'dependency dependency-conflict' : 'dependency'}>${points.slice(1).map((point, index) => {
        const previous = points[index]!;
        const lastSegment = index === points.length - 2;
        return svg`<line x1=${x(previous.x)} y1=${y(previous.y)} x2=${x(point.x)} y2=${y(point.y)}
            marker-end=${lastSegment ? `url(#gantt-arrow${conflict ? '-conflict' : ''})` : nothing}></line>`;
      })}</g>`);
    }
  }
  if (!paths.length) return nothing;
  return html`<svg part="dependencies" aria-hidden="true" focusable="false"
      style=${styleMap({ '--_lr-gantt-row': String(first), '--_lr-gantt-span': String(height) })}>
      <defs>
        <marker id="gantt-arrow" class="arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z"></path></marker>
        <marker id="gantt-arrow-conflict" class="arrow conflict" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z"></path></marker>
      </defs>${paths}</svg>`;
}
