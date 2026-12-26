import { DAY_MS, dayOfWeek } from '../../../internal/calendar-event-time.js';

/** Time-axis units, finest first. Wall-clock milliseconds read civil fields as UTC, so every
 *  civil day is one equal 24-hour unit regardless of daylight-saving changes. */
export type TimeScaleUnit = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

export const TIME_SCALE_UNITS: readonly TimeScaleUnit[] = Object.freeze(['hour', 'day', 'week', 'month', 'quarter', 'year']);

const HOUR_MS = 3_600_000;
/** The latest (and, negated, the earliest) time a `Date` can hold. */
const MAX_DATE_MS = 8_640_000_000_000_000;
const MONTH_DAYS = 365.2425 / 12;
const NOMINAL: Record<TimeScaleUnit, number> = {
  hour: HOUR_MS,
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: MONTH_DAYS * DAY_MS,
  quarter: 3 * MONTH_DAYS * DAY_MS,
  year: 12 * MONTH_DAYS * DAY_MS,
};

/** Nominal length of one unit in milliseconds: exact up to a week, the Gregorian mean above. */
export function unitMs(unit: TimeScaleUnit): number {
  return NOMINAL[unit];
}

function monthsOf(unit: TimeScaleUnit): number {
  return unit === 'month' ? 1 : unit === 'quarter' ? 3 : 12;
}

/** The first day of the calendar unit (month or coarser) `count` units after the one containing a wall time. */
function calendarBoundary(wall: number, unit: TimeScaleUnit, count: number): number {
  const date = new Date(Math.floor(wall / DAY_MS) * DAY_MS);
  const step = monthsOf(unit);
  return new Date(0).setUTCFullYear(date.getUTCFullYear(), (Math.floor(date.getUTCMonth() / step) + count) * step, 1);
}

/** The start of the unit containing a wall time; weeks start on `firstDay` (0 = Sunday). `NaN` for
 *  a month or coarser unit that starts before the earliest date. */
export function floorWall(wall: number, unit: TimeScaleUnit, firstDay: number): number {
  if (unit === 'hour') return Math.floor(wall / HOUR_MS) * HOUR_MS;
  const day = Math.floor(wall / DAY_MS);
  if (unit === 'day') return day * DAY_MS;
  if (unit === 'week') return (day - ((dayOfWeek(day) - firstDay + 7) % 7)) * DAY_MS;
  return calendarBoundary(wall, unit, 0);
}

/** A unit boundary moved by whole units (calendar units keep the first of the month). */
export function addWall(wall: number, unit: TimeScaleUnit, count: number): number {
  if (unit === 'hour' || unit === 'day' || unit === 'week') return wall + count * NOMINAL[unit];
  const date = new Date(wall);
  date.setUTCMonth(date.getUTCMonth() + count * monthsOf(unit));
  return date.getTime();
}

/** The header tiers of a scale: a coarser major tier above the scale's own minor ticks. */
export function scaleTiers(scale: TimeScaleUnit): { readonly major: TimeScaleUnit; readonly minor: TimeScaleUnit } {
  switch (scale) {
    case 'hour': return { major: 'day', minor: 'hour' };
    case 'day': return { major: 'month', minor: 'day' };
    case 'week': return { major: 'month', minor: 'week' };
    case 'month': return { major: 'year', minor: 'month' };
    default: return { major: 'year', minor: 'quarter' };
  }
}

/** Contiguous unit ticks `[start, end)` covering `[from, to)`, at most `max` of them. A unit
 *  reaching past the earliest or latest date is cut there, so every tick has valid bounds. */
export function wallTicks(from: number, to: number, unit: TimeScaleUnit, firstDay: number, max = 2_000): { start: number; end: number }[] {
  const ticks: { start: number; end: number }[] = [];
  if (!Number.isFinite(from) || !Number.isFinite(to)) return ticks;
  const floor = floorWall(from, unit, firstDay);
  let start = floor >= -MAX_DATE_MS ? floor : -MAX_DATE_MS;
  // Counted from the unit itself: a cut first tick is shorter than one unit.
  let next = Number.isNaN(floor) ? calendarBoundary(from, unit, 1) : addWall(floor, unit, 1);
  while (ticks.length < max) {
    const end = next <= MAX_DATE_MS ? next : MAX_DATE_MS;
    if (!(end > start)) break;
    ticks.push({ start, end });
    if (end >= to) break;
    start = end;
    next = addWall(start, unit, 1);
  }
  return ticks;
}
