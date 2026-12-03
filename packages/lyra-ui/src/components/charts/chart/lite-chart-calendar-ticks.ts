import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { offsetReader } from '../../../internal/zoned-calendar-day.js';

export type LyraChartTimeUnit = 'hour' | 'day' | 'month';

const HOUR = 3_600_000;
const DAY = 86_400_000;

/**
 * The IANA zone a chart `time-zone` value names. Blank or missing keeps UTC, `local` reads the
 * runtime's zone, and a zone the runtime cannot resolve falls back to UTC.
 */
export function resolveChartTimeZone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return 'UTC';
  const requested = value.trim();
  try {
    const zone = requested.toLowerCase() === 'local' ? getDateTimeFormat('en', {}).resolvedOptions().timeZone : requested;
    return zone ? getDateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone : 'UTC';
  } catch {
    return 'UTC';
  }
}

/** The first instant whose wall-clock reading in the zone reaches `wall`. A wall time repeated by a
 *  backward transition resolves to its earlier occurrence; one skipped by a forward transition
 *  resolves to the transition itself, where the new unit begins. */
function wallStart(wall: number, offsetAt: (timestamp: number) => number): number {
  const offsets = [offsetAt(wall - DAY), offsetAt(wall), offsetAt(wall + DAY)];
  const exact = offsets.map(offset => wall - offset).filter(instant => instant + offsetAt(instant) === wall);
  if (exact.length) return Math.min(...exact);
  let low = wall - Math.max(...offsets);
  let high = wall - Math.min(...offsets);
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (middle + offsetAt(middle) >= wall) high = middle;
    else low = middle;
  }
  return high;
}

/** Calendar boundaries in `timeZone` (default UTC) on an epoch-millisecond domain. */
export function calendarTicks(min: number, max: number, unit: LyraChartTimeUnit, limit: number, locale: string, timeZone = 'UTC') {
  if (!Number.isFinite(new Date(min).getTime()) || !Number.isFinite(new Date(max).getTime()) || min > max) return [];
  try {
    return zonedCalendarTicks(min, max, unit, limit, locale, timeZone);
  } catch {
    return timeZone === 'UTC' ? [] : zonedCalendarTicks(min, max, unit, limit, locale, 'UTC');
  }
}

function zonedCalendarTicks(min: number, max: number, unit: LyraChartTimeUnit, limit: number, locale: string, timeZone: string) {
  const offsetAt = timeZone === 'UTC' ? () => 0 : offsetReader(timeZone);
  // Boundaries are enumerated on the zone's wall clock, read as if it were UTC, then mapped back.
  const wallMin = min + offsetAt(min);
  const wallMax = max + offsetAt(max);
  const first = new Date(wallMin);
  const last = new Date(wallMax);
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime())) return [];
  const monthIndex = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();
  const duration = unit === 'hour' ? HOUR : DAY;
  let start = unit === 'month' ? monthIndex(first) : Math.ceil(wallMin / duration);
  const end = unit === 'month' ? monthIndex(last) : Math.floor(wallMax / duration);
  if (unit === 'month' && (first.getUTCDate() !== 1 || wallMin % DAY !== 0)) start++;
  const stride = Math.max(1, Math.ceil((end - start + 1) / limit));
  const options: Intl.DateTimeFormatOptions = unit === 'hour' ? { hour: 'numeric', minute: '2-digit' }
    : unit === 'day' ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' };
  if (unit === 'hour' && Math.floor(wallMin / DAY) !== Math.floor(wallMax / DAY)) {
    options.month = 'short';
    options.day = 'numeric';
  }
  if (first.getUTCFullYear() !== last.getUTCFullYear()) options.year = 'numeric';
  const format = getDateTimeFormat(locale, { ...options, timeZone });
  const ticks: { value: number; label: string }[] = [];
  for (let boundary = start; boundary <= end; boundary += stride) {
    const date = new Date(0);
    const wall = unit === 'month' ? date.setUTCFullYear(Math.floor(boundary / 12), boundary - Math.floor(boundary / 12) * 12, 1)
      : boundary * duration;
    const value = timeZone === 'UTC' ? wall : wallStart(wall, offsetAt);
    if (value < min || value > max || value <= (ticks.at(-1)?.value ?? -Infinity)) continue;
    ticks.push({ value, label: format.format(value) });
  }
  return ticks;
}
