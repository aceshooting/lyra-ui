import { dateTimeFormat } from '../../../internal/calendar-core.js';
import {
  DAY_MS,
  MINUTE_MS,
  dayToUtcDate,
  wallOf,
  wallToInstant,
  type ZoneOffset,
} from '../../../internal/calendar-event-time.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { layoutOverlaps, packLanes } from '../../../internal/interval-layout.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { normalizeTimeSpan, readOwnString, readOwnValue, recordKeyBase } from '../../../internal/time-records.js';
import type { CalendarEvent } from '../calendar/calendar.class.js';

/**
 * One scheduler event. Every `lr-calendar` `CalendarEvent` is a valid scheduler event; `end` and
 * `allDay` are scheduler additions that `lr-calendar` ignores.
 */
export interface LyraSchedulerEvent extends CalendarEvent {
  /** Exclusive end (`Date`, epoch ms, ISO day or ISO date-time). Absent or not after the start:
   *  one day for an all-day event, one slot for a timed one. */
  readonly end?: string | number | Date;
  /** Show in the all-day row. Implied when `date` is an ISO day (`YYYY-MM-DD`). */
  readonly allDay?: boolean;
}

/** Time-grid presentations. */
export type LyraSchedulerView = 'day' | 'week' | 'work-week';

/** @deprecated Use `LyraSchedulerView`. */
export type SchedulerView = LyraSchedulerView;

/** Proposal carried by `lr-event-create-request`. */
export interface LyraSchedulerCreateDetail {
  readonly start: Date;
  readonly end: Date;
  readonly allDay: boolean;
  /** All-day proposals only: the first ISO day. Store this, not `start`, to keep the event all-day. */
  readonly startDay?: string;
  /** All-day proposals only: the exclusive ISO end day. */
  readonly endDay?: string;
}

/** Proposal carried by `lr-event-move-request` and `lr-event-resize-request`. */
export interface LyraSchedulerChangeDetail {
  /** The caller's event, by identity. */
  readonly event: LyraSchedulerEvent;
  readonly start: Date;
  readonly end: Date;
  readonly allDay: boolean;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  /** All-day proposals only: the first ISO day. Store this, not `start`, to keep the event all-day. */
  readonly startDay?: string;
  /** All-day proposals only: the exclusive ISO end day. */
  readonly endDay?: string;
}

export const SCHEDULER_VIEW = literalSetConverter<SchedulerView>(['day', 'week', 'work-week'], 'week');
export const SLOT_MINUTES = [5, 10, 15, 20, 30, 60] as const;
/** Events (timed and all-day) mounted per view before the rest collapse behind a notice. */
const MAX_RENDERED_EVENTS = 500;
/** All-day lanes drawn before a day's remaining all-day events collapse behind a "+N more" disclosure. */
export const MAX_ALL_DAY_LANES = 3;
/** Shortest keyboard-grid row in minutes: shorter slots still snap drags, but the grid's
 *  accessibility tree stays at quarter hours (96 rows a day) instead of 288. */
export const MIN_GRID_MINUTES = 15;

export interface SchedulerItem {
  readonly key: string;
  /** A caller ID that was unambiguous in the source collection. */
  readonly rebindKey?: string;
  readonly source: LyraSchedulerEvent;
  readonly title: string;
  readonly color?: string;
  readonly textColor?: string;
  readonly allDay: boolean;
  /** Timed: instants. All-day: civil-day numbers, end exclusive. */
  readonly start: number;
  readonly end: number;
  readonly order: number;
}

export type SchedulerChangeKind = 'create' | 'move' | 'resize';

/** A proposed placement shown before (preview) or after (pending) its request event. */
export interface SchedulerProposal {
  readonly kind: SchedulerChangeKind;
  readonly item?: SchedulerItem;
  readonly allDay: boolean;
  /** Timed: wall-clock ms. All-day: civil-day numbers. */
  readonly start: number;
  readonly end: number;
}

export interface SchedulerPreview extends SchedulerProposal {
  readonly grabbed?: boolean;
  readonly origin?: { readonly start: number; readonly end: number };
  readonly focusDay?: number;
}

interface SchedulerSegment {
  readonly item: SchedulerItem;
  readonly key: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly continuesBefore: boolean;
  readonly continuesAfter: boolean;
  readonly preview: boolean;
  readonly pending: boolean;
  column: number;
  span: number;
  columns: number;
}

export interface SchedulerBar {
  readonly item: SchedulerItem;
  readonly key: string;
  readonly first: number;
  readonly last: number;
  readonly preview: boolean;
  readonly pending: boolean;
  lane: number;
}

/** An item as drawn, and whether a previewed or a requested change is applied to it. */
export interface SchedulerDisplayItem {
  readonly item: SchedulerItem;
  readonly preview: boolean;
  readonly pending: boolean;
}

/** A drawn item with its wall times and the day it starts on, as a fraction. */
export interface VisibleSchedulerItem extends SchedulerDisplayItem {
  readonly first: number;
  readonly wallStart: number;
  readonly wallEnd: number;
}

export interface SchedulerLayoutResult {
  readonly byDay: SchedulerSegment[][];
  readonly itemsByKey: ReadonlyMap<string, SchedulerItem>;
  readonly order: SchedulerOrderEntry[];
  readonly bars: SchedulerBar[];
  /** Events past the render cap. */
  readonly hidden: number;
  readonly total: number;
}

/** One keyboard-navigable event position: a timed segment's day, or an all-day bar's days. */
export interface SchedulerOrderEntry {
  readonly key: string;
  readonly dayIndex: number;
  readonly lastIndex: number;
  readonly minute: number;
}

export interface SchedulerColumnRect {
  readonly day: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly height: number;
}

export interface SchedulerCursor {
  readonly day: number;
  readonly slot: number;
  readonly anchor: number;
}

export interface SchedulerGesture {
  /** The element that takes pointer capture once the press is a drag. */
  readonly element: HTMLElement;
  readonly kind: SchedulerChangeKind;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly item?: SchedulerItem;
  /** Pressed day and minute (timed) or day (all-day). */
  readonly day: number;
  readonly minute: number;
  moved: boolean;
}

/** Projects caller records into the fields the scheduler renders; malformed rows are omitted. */
export function projectSchedulerItems(values: readonly unknown[], offset: ZoneOffset): SchedulerItem[] {
  const items: SchedulerItem[] = [];
  const seen = new Map<string, number>();
  values.forEach((value, order) => {
    if (!isSafeNonArrayObject(value)) return;
    const title = readOwnString(value, 'title');
    if (!title || !title.trim()) return;
    const span = normalizeTimeSpan(readOwnValue(value, 'date'), readOwnValue(value, 'end'), offset, readOwnValue(value, 'allDay') === true);
    if (!span) return;
    const base = recordKeyBase(readOwnValue(value, 'id'), order);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    items.push({
      key: count ? `duplicate:${order}` : base,
      rebindKey: base.startsWith('id:') ? base : undefined,
      source: value as unknown as LyraSchedulerEvent,
      title,
      color: readOwnString(value, 'color'),
      textColor: readOwnString(value, 'textColor'),
      allDay: span.allDay,
      start: span.start,
      end: span.end,
      order,
    });
  });
  return items.map(item => Object.freeze(
    item.rebindKey && seen.get(item.rebindKey) !== 1 ? { ...item, rebindKey: undefined } : item
  ));
}

/** Resolve timed proposals consistently for the preview, announcement and request. */
export function schedulerProposalTimes(
  { start, end, allDay, kind, item }: SchedulerProposal,
  offset: ZoneOffset,
  slotMinutes: number,
): { start: number; end: number } {
  if (allDay) return { start, end };
  // An unchanged start may be the second occurrence of a repeated hour. Keep that
  // instant and the same offset for an end that still falls within that hour.
  const instant = item && wallOf(item.start, offset) === start ? item.start : wallToInstant(start, offset);
  const span = end - start;
  const slot = slotMinutes * MINUTE_MS;
  // Short moves and the repeated-hour fallback in timedWallEnd carry their own duration.
  if (kind === 'move' && span > 0 && (span < slot ||
    (item && item.end - item.start === span && wallOf(item.end, offset) <= wallOf(item.start, offset)))) {
    return { start: instant, end: instant + span };
  }
  // Even a slot across a skipped hour must advance.
  const elapsedEnd = instant + span;
  const resolvedEnd = wallOf(elapsedEnd, offset) === end ? elapsedEnd : wallToInstant(end, offset);
  return { start: instant, end: Math.max(resolvedEnd, instant + slot) };
}

/** The items that pending and previewed proposals change, with the change applied, plus proposed new events. */
export function schedulerProposedItems(
  items: readonly SchedulerItem[],
  pending: readonly SchedulerProposal[],
  preview: SchedulerProposal | undefined,
  offset: ZoneOffset,
  newEventTitle: string,
  slotMinutes: number,
): SchedulerDisplayItem[] {
  if (pending.length === 0 && !preview) return [];
  const overrides = new Map<LyraSchedulerEvent, { proposal: SchedulerProposal; preview: boolean }>();
  const created: { proposal: SchedulerProposal; preview: boolean }[] = [];
  for (const proposal of pending) {
    if (proposal.item) overrides.set(proposal.item.source, { proposal, preview: false });
    else created.push({ proposal, preview: false });
  }
  if (preview) {
    if (preview.item) overrides.set(preview.item.source, { proposal: preview, preview: true });
    else created.push({ proposal: preview, preview: true });
  }
  const toItem = (base: SchedulerItem | undefined, proposal: SchedulerProposal, key: string): SchedulerItem => Object.freeze({
    key,
    rebindKey: base?.rebindKey,
    source: base?.source ?? ({ date: '', title: '' } as LyraSchedulerEvent),
    title: base?.title ?? newEventTitle,
    color: base?.color,
    textColor: base?.textColor,
    allDay: proposal.allDay,
    ...schedulerProposalTimes(proposal, offset, slotMinutes),
    order: base?.order ?? Number.MAX_SAFE_INTEGER,
  });
  const result: SchedulerDisplayItem[] = [];
  for (const item of items) {
    const override = overrides.get(item.source);
    if (override) result.push({ item: toItem(item, override.proposal, item.key), preview: override.preview, pending: !override.preview });
  }
  created.forEach(({ proposal, preview: isPreview }, index) =>
    result.push({ item: toItem(undefined, proposal, `new:${index}`), preview: isPreview, pending: !isPreview }));
  return result;
}

/** When clocks turn back and the end reads no later than the start, draw the elapsed time. */
function timedWallEnd(item: SchedulerItem, start: number, offset: ZoneOffset, slotMinutes: number): number {
  const end = wallOf(item.end, offset);
  return end > start ? end : start + (item.end - item.start || slotMinutes * MINUTE_MS);
}

/** Where the items that `days` and their visible hours can draw start and end. */
export function visibleSchedulerItems(
  displayItems: readonly SchedulerDisplayItem[],
  days: readonly number[],
  range: readonly [number, number],
  slotMinutes: number,
  offset: ZoneOffset,
): VisibleSchedulerItem[] {
  const [rangeStart, rangeEnd] = range;
  const firstDay = days[0]!;
  const lastDay = days[days.length - 1]!;
  const firstWall = firstDay * DAY_MS;
  const afterLastWall = (lastDay + 1) * DAY_MS;
  const rangeStartMs = rangeStart * MINUTE_MS;
  const rangeEndMs = rangeEnd * MINUTE_MS;
  const visible: VisibleSchedulerItem[] = [];
  // Only what a visible day and its hours can draw counts toward the cap.
  for (let i = 0; i < displayItems.length; i += 1) {
    const entry = displayItems[i]!;
    const { item } = entry;
    if (item.allDay) {
      if (item.end > firstDay && item.start <= lastDay && days.some(day => day >= item.start && day < item.end)) {
        visible.push({ item, preview: entry.preview, pending: entry.pending, first: item.start, wallStart: 0, wallEnd: 0 });
      }
      continue;
    }
    const wallStart = wallOf(item.start, offset);
    const wallEnd = timedWallEnd(item, wallStart, offset, slotMinutes);
    if (wallEnd > firstWall && wallStart < afterLastWall &&
      days.some(day => wallEnd > day * DAY_MS + rangeStartMs && wallStart < day * DAY_MS + rangeEndMs)) {
      visible.push({ item, preview: entry.preview, pending: entry.pending, first: wallStart / DAY_MS, wallStart, wallEnd });
    }
  }
  return visible;
}

/** Orders and places the `visible` items, which it sorts in place. */
export function computeSchedulerLayout(
  visible: VisibleSchedulerItem[],
  days: readonly number[],
  [rangeStart, rangeEnd]: readonly [number, number],
  allDayExpanded: boolean,
): SchedulerLayoutResult {
  const dayCount = days.length;
  const rangeStartMs = rangeStart * MINUTE_MS;
  const rangeEndMs = rangeEnd * MINUTE_MS;
  visible.sort((a, b) => a.first - b.first || Number(b.item.allDay) - Number(a.item.allDay) || a.item.order - b.item.order);
  // Previews and pending proposals always render: they are what the user is acting on.
  const kept = visible.length <= MAX_RENDERED_EVENTS
    ? visible
    : visible.filter((entry, index) => index < MAX_RENDERED_EVENTS || entry.preview || entry.pending);
  const byDay = Array.from({ length: dayCount }, (): SchedulerSegment[] => []);
  const itemsByKey = new Map<string, SchedulerItem>();
  const bars: SchedulerBar[] = [];
  for (let i = 0; i < kept.length; i += 1) {
    const { item, preview, pending, wallStart, wallEnd } = kept[i]!;
    itemsByKey.set(item.key, item);
    if (item.allDay) {
      let first = -1;
      let last = -1;
      for (let d = 0; d < dayCount; d += 1) {
        const day = days[d]!;
        if (day >= item.start && day < item.end) {
          if (first < 0) first = d;
          last = d;
        }
      }
      if (first >= 0) bars.push({ item, key: item.key, first, last, preview, pending, lane: 0 });
      continue;
    }
    for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
      const base = days[dayIndex]! * DAY_MS;
      if (wallEnd <= base + rangeStartMs || wallStart >= base + rangeEndMs) continue;
      const startMinute = Math.max((wallStart - base) / MINUTE_MS, rangeStart);
      const endMinute = Math.min((wallEnd - base) / MINUTE_MS, rangeEnd);
      if (endMinute <= startMinute) continue;
      byDay[dayIndex]!.push({
        item, key: item.key, startMinute, endMinute, preview, pending,
        continuesBefore: wallStart < base + rangeStartMs,
        continuesAfter: wallEnd > base + rangeEndMs,
        column: 0, span: 1, columns: 1,
      });
    }
  }
  for (const daySegments of byDay) {
    if (!daySegments.length) continue;
    const placed = layoutOverlaps(daySegments.map(segment => ({ start: segment.startMinute, end: segment.endMinute })));
    for (let i = 0; i < daySegments.length; i += 1) Object.assign(daySegments[i]!, placed[i]);
  }
  if (bars.length > 0) {
    const lanes = packLanes(bars.map(bar => ({ start: bar.first, end: bar.last + 1 })));
    for (let i = 0; i < bars.length; i += 1) bars[i]!.lane = lanes[i]!;
  }
  const order = orderedSchedulerKeys(byDay, bars, allDayExpanded);
  return { byDay, bars, order, itemsByKey, hidden: visible.length - kept.length, total: visible.length };
}

const SCHEDULER_TIME_FORMAT_CACHE_LIMIT = 4096;
const schedulerTimeFormatCache = new Map<string, string>();
let lastDateTimeFormatCtor: unknown = Intl.DateTimeFormat;
let lastFormatRangeFn: unknown = Intl.DateTimeFormat.prototype.formatRange;

/** Timed events without a positive duration occupy a slot. */
export function schedulerEffectiveEnd(item: SchedulerItem, slotMinutes: number): number {
  return item.allDay || item.end > item.start ? item.end : item.start + slotMinutes * MINUTE_MS;
}

/** Spoken and visible time text of an item, e.g. "Tuesday, March 3, 9:00 – 9:30 AM". */
export function formatSchedulerItemTime(
  item: SchedulerItem,
  withDate: boolean,
  locale: string,
  intlZone: string | undefined,
  slotMinutes: number,
  offset?: ZoneOffset,
): string {
  const ctor = Intl.DateTimeFormat;
  const formatRangeFn = ctor.prototype.formatRange;
  if (ctor !== lastDateTimeFormatCtor || formatRangeFn !== lastFormatRangeFn) {
    schedulerTimeFormatCache.clear();
    lastDateTimeFormatCtor = ctor;
    lastFormatRangeFn = formatRangeFn;
  }
  const effectiveEnd = schedulerEffectiveEnd(item, slotMinutes);
  let key: string;
  if (!item.allDay && !withDate && offset) {
    const wallStart = wallOf(item.start, offset);
    const wallEnd = wallOf(effectiveEnd, offset);
    const startDay = Math.floor(wallStart / DAY_MS);
    if (
      startDay === Math.floor(wallEnd / DAY_MS) &&
      wallEnd > wallStart &&
      effectiveEnd - item.start === wallEnd - wallStart
    ) {
      key = `t:${wallStart - startDay * DAY_MS}:${wallEnd - startDay * DAY_MS}:${locale}`;
    } else {
      key = `${item.start}:${effectiveEnd}:0:0:${locale}:${intlZone ?? ''}`;
    }
  } else {
    key = `${item.start}:${effectiveEnd}:${item.allDay ? 1 : 0}:${withDate ? 1 : 0}:${locale}:${intlZone ?? ''}`;
  }
  const cached = schedulerTimeFormatCache.get(key);
  if (cached !== undefined) {
    if (schedulerTimeFormatCache.size >= SCHEDULER_TIME_FORMAT_CACHE_LIMIT) {
      schedulerTimeFormatCache.delete(key);
      schedulerTimeFormatCache.set(key, cached);
    }
    return cached;
  }

  let formatted: string;
  if (item.allDay) {
    const format = dateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    const first = dayToUtcDate(item.start);
    const last = dayToUtcDate(item.end - 1);
    formatted = (item.end - item.start > 1 ? format.formatRange(first, last) : format.format(first)).replace(/\p{Zs}/gu, ' ');
  } else {
    const start = new Date(item.start);
    const end = new Date(effectiveEnd);
    const options: Intl.DateTimeFormatOptions = withDate
      ? { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { hour: 'numeric', minute: '2-digit' };
    const format = dateTimeFormat(locale, intlZone ? { ...options, timeZone: intlZone } : options);
    try {
      formatted = format.formatRange(start, end).replace(/\p{Zs}/gu, ' ');
    } catch {
      formatted = format.format(start);
    }
  }
  if (schedulerTimeFormatCache.size >= SCHEDULER_TIME_FORMAT_CACHE_LIMIT) {
    const oldest = schedulerTimeFormatCache.keys().next().value;
    if (oldest !== undefined) schedulerTimeFormatCache.delete(oldest);
  }
  schedulerTimeFormatCache.set(key, formatted);
  return formatted;
}

export function formatSchedulerRangeTitle(days: readonly number[], locale: string): string {
  const first = dayToUtcDate(days[0]!);
  if (days.length === 1) {
    return dateTimeFormat(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(first);
  }
  return dateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    .formatRange(first, dayToUtcDate(days[days.length - 1]!))
    .replace(/\p{Zs}/gu, ' ');
}

/** Indexes of `days` on which a timed wall-clock span `[start, end)` draws a segment within the visible hours. */
export function schedulerTimedDayIndexes(
  start: number,
  end: number,
  days: readonly number[],
  range: readonly [number, number],
): number[] {
  const [rangeStart, rangeEnd] = range;
  const indexes: number[] = [];
  days.forEach((day, index) => {
    const base = day * DAY_MS;
    if (Math.min((end - base) / MINUTE_MS, rangeEnd) > Math.max((start - base) / MINUTE_MS, rangeStart)) indexes.push(index);
  });
  return indexes;
}

/** Proposal of `item` at its current placement, in the proposal's units. */
export function proposalOfSchedulerItem(
  item: SchedulerItem,
  kind: SchedulerChangeKind,
  offset: ZoneOffset,
  slotMinutes: number,
): SchedulerProposal {
  if (item.allDay) return { kind, item, allDay: true, start: item.start, end: item.end };
  const start = wallOf(item.start, offset);
  return { kind, item, allDay: false, start, end: timedWallEnd(item, start, offset, slotMinutes) };
}

/** Carries the user's change in `preview` over to `next`, the refreshed placement of the same event.
 *  `undefined` when it no longer fits: another kind of event, or a picked-up one that is not drawn. */
export function rebaseSchedulerPreview(
  preview: SchedulerPreview,
  previous: SchedulerProposal,
  next: SchedulerProposal,
  days: readonly number[],
  range: readonly [number, number],
  slotMinutes: number,
): SchedulerPreview | undefined {
  if (preview.allDay !== next.allDay) return undefined;
  const { origin = previous } = preview;
  const shift = preview.start - origin.start;
  const start = next.start + shift;
  // A keyboard pick-up can include a resize as well as a move.
  const endShift = preview.end - origin.end;
  const end = endShift === shift ? next.end + shift : Math.max(next.end + endShift, start + (next.allDay ? 1 : slotMinutes * MINUTE_MS));
  const rebased = { ...preview, item: next.item, start, end };
  if (!preview.grabbed) return rebased;
  const shown = next.allDay
    ? days.flatMap((day, index) => day >= start && day < end ? [index] : [])
    : schedulerTimedDayIndexes(start, end, days, range);
  if (!shown.length) return undefined;
  const focusDay = shown.includes(preview.focusDay!) ? preview.focusDay! : shown[0]!;
  return { ...rebased, origin: { start: next.start, end: next.end }, focusDay };
}

/** Navigable events in reading order. All-day bars in collapsed lanes are left out. */
function orderedSchedulerKeys(
  byDay: SchedulerSegment[][],
  bars: readonly SchedulerBar[],
  allDayExpanded: boolean,
): SchedulerOrderEntry[] {
  const entries = bars.filter(bar => allDayExpanded || bar.lane < MAX_ALL_DAY_LANES)
    .map(bar => ({ key: bar.key, dayIndex: bar.first, lastIndex: bar.last, minute: -1, column: bar.lane }));
  byDay.forEach((segments, dayIndex) => {
    for (const { key, startMinute, column } of segments) {
      entries.push({ key, dayIndex, lastIndex: dayIndex, minute: startMinute, column });
    }
  });
  return entries.sort((a, b) => a.dayIndex - b.dayIndex || a.minute - b.minute || a.column - b.column);
}

/** The events' single tab stop, preferring the active event on the shown day. */
export function resolveSchedulerEventTabStop(
  order: readonly SchedulerOrderEntry[],
  shownIndex: number,
  activeEventKey: string,
): SchedulerOrderEntry | undefined {
  const covers = (entry: SchedulerOrderEntry) => entry.dayIndex <= shownIndex && entry.lastIndex >= shownIndex;
  return order.find(entry => entry.key === activeEventKey && covers(entry)) ??
    order.find(covers) ??
    order.find(entry => entry.key === activeEventKey) ??
    order[0];
}

/** Whether a grid row's wall time on `day` was skipped by a daylight-saving change. */
export function schedulerGapRows(
  day: number,
  rows: number,
  rangeStart: number,
  gridMinutes: number,
  offset: ZoneOffset,
): ReadonlySet<number> {
  const base = day * DAY_MS;
  const gaps = new Set<number>();
  if (offset(base - DAY_MS / 2) === offset(base + DAY_MS + DAY_MS / 2)) return gaps;
  for (let row = 0; row < rows; row += 1) {
    const wall = base + (rangeStart + row * gridMinutes) * MINUTE_MS;
    if (wallOf(wallToInstant(wall, offset), offset) !== wall) gaps.add(row);
  }
  return gaps;
}

/** The row nearest `row` on `day` that a daylight-saving change did not skip, later rows first. */
export function nearestOpenSchedulerRow(
  day: number,
  row: number,
  rows: number,
  rangeStart: number,
  gridMinutes: number,
  offset: ZoneOffset,
): number {
  const gaps = schedulerGapRows(day, rows, rangeStart, gridMinutes, offset);
  if (!gaps.has(row)) return row;
  for (let distance = 1; distance < rows; distance += 1) {
    if (row + distance < rows && !gaps.has(row + distance)) return row + distance;
    if (row - distance >= 0 && !gaps.has(row - distance)) return row - distance;
  }
  return row;
}

export function resolveSchedulerSlotCursor(
  cursor: SchedulerCursor | undefined,
  days: readonly number[],
  shown: number,
  rows: number,
  rangeStart: number,
  gridMinutes: number,
  offset: ZoneOffset,
): SchedulerCursor {
  if (cursor && days.includes(cursor.day)) {
    const { day, slot: stored, anchor } = cursor;
    const slot = nearestOpenSchedulerRow(day, Math.min(stored, rows - 1), rows, rangeStart, gridMinutes, offset);
    if (slot === stored && anchor < rows) return cursor;
    return { day, slot, anchor: anchor === stored ? slot : Math.min(anchor, rows - 1) };
  }
  const slot = nearestOpenSchedulerRow(shown, 0, rows, rangeStart, gridMinutes, offset);
  return { day: shown, slot, anchor: slot };
}

export function schedulerPointAt(
  columns: readonly SchedulerColumnRect[],
  x: number,
  y: number,
  range: readonly [number, number],
): { day: number; minute: number } {
  let best = columns[0]!;
  for (const column of columns) {
    if (x >= Math.min(column.left, column.right) && x < Math.max(column.left, column.right)) { best = column; break; }
    const distance = Math.min(Math.abs(x - column.left), Math.abs(x - column.right));
    if (distance < Math.min(Math.abs(x - best.left), Math.abs(x - best.right))) best = column;
  }
  const [rangeStart, rangeEnd] = range;
  const fraction = best.height > 0 ? (y - best.top) / best.height : 0;
  return { day: best.day, minute: rangeStart + Math.min(Math.max(fraction, 0), 1) * (rangeEnd - rangeStart) };
}

export function schedulerCreateSpan(
  day: number,
  anchorMinute: number,
  minute: number,
  slotMinutes: number,
  range: readonly [number, number],
): { start: number; end: number } {
  const [rangeStart, rangeEnd] = range;
  const a = Math.floor((anchorMinute - rangeStart) / slotMinutes);
  const b = Math.floor((Math.min(minute, rangeEnd - 1e-6) - rangeStart) / slotMinutes);
  const base = day * DAY_MS;
  return {
    start: base + (rangeStart + Math.min(a, b) * slotMinutes) * MINUTE_MS,
    end: base + Math.min(rangeStart + (Math.max(a, b) + 1) * slotMinutes, rangeEnd) * MINUTE_MS,
  };
}
