import { DAY_MS, dayOfWeek } from './calendar-event-time.js';

/** Time-axis units, finest first. Wall-clock milliseconds read civil fields as UTC, so every
 *  civil day is one equal 24-hour unit regardless of daylight-saving changes. */
export type TimeScaleUnit = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

export const TIME_SCALE_UNITS: readonly TimeScaleUnit[] = Object.freeze(['hour', 'day', 'week', 'month', 'quarter', 'year']);

const HOUR_MS = 3_600_000;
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

/** The start of the unit containing a wall time; weeks start on `firstDay` (0 = Sunday). */
export function floorWall(wall: number, unit: TimeScaleUnit, firstDay: number): number {
  if (unit === 'hour') return Math.floor(wall / HOUR_MS) * HOUR_MS;
  const day = Math.floor(wall / DAY_MS);
  if (unit === 'day') return day * DAY_MS;
  if (unit === 'week') return (day - ((dayOfWeek(day) - firstDay + 7) % 7)) * DAY_MS;
  const date = new Date(day * DAY_MS);
  const step = monthsOf(unit);
  const month = Math.floor(date.getUTCMonth() / step) * step;
  return new Date(0).setUTCFullYear(date.getUTCFullYear(), month, 1);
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

/** Contiguous unit ticks `[start, end)` covering `[from, to)`, at most `max` of them. */
export function wallTicks(from: number, to: number, unit: TimeScaleUnit, firstDay: number, max = 2_000): { start: number; end: number }[] {
  const ticks: { start: number; end: number }[] = [];
  if (!Number.isFinite(from) || !Number.isFinite(to)) return ticks;
  let start = floorWall(from, unit, firstDay);
  while (ticks.length < max) {
    const end = addWall(start, unit, 1);
    ticks.push({ start, end });
    if (end >= to || !(end > start)) break;
    start = end;
  }
  return ticks;
}
