import { formatIsoDate, localDate, parseIsoDate, utcDate } from './calendar-date.js';
import { formatISO, parseISO } from './calendar-core.js';
import { isDateObject } from './dom-guards.js';
import { getDateTimeFormat } from './intl-cache.js';

const DAY = 86_400_000;

/** Reads the UTC offset in milliseconds for an instant in the named calendar zone. */
export function offsetReader(zone: string): (timestamp: number) => number {
  // The formatter supplies a machine-readable offset, including historical offsets with seconds.
  const formatter = getDateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset', numberingSystem: 'latn' });
  return timestamp => {
    const name = formatter.formatToParts(timestamp).find(part => part.type === 'timeZoneName')?.value;
    if (name === 'GMT' || name === 'UTC') return 0;
    const match = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(name ?? '');
    if (!match) throw new RangeError('Unrecognized time zone offset.');
    return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)) * 1000;
  };
}

/** The ISO calendar day containing the instant in the named zone, or null for unsupported inputs. */
export function instantToZonedDate(instant: Date, zone: string): string | null {
  if (!isDateObject(instant) || !zone) return null;
  try {
    const timestamp = Date.prototype.getTime.call(instant);
    if (!Number.isFinite(timestamp)) return null;
    const wall = new Date(timestamp + offsetReader(zone)(timestamp));
    const year = wall.getUTCFullYear();
    return year >= 0 && year <= 9999 ? formatIsoDate(year, wall.getUTCMonth() + 1, wall.getUTCDate()) : null;
  } catch { return null; }
}

/** First or last millisecond belonging to the ISO day in the named zone. Returns null for a skipped day. */
export function zonedDateToInstant(iso: string, zone: string, edge: 'start' | 'end' = 'start'): Date | null {
  const parts = parseIsoDate(iso);
  if (!parts || !zone) return null;
  const wallStart = utcDate(parts.y, parts.m - 1, parts.d).getTime();
  const wallEnd = wallStart + DAY;
  let first = Infinity;
  let last = -Infinity;
  // Intersect the civil day with each constant-offset interval around it. A transition can
  // skip midnight, repeat it, or move an entire date across the international date line.
  const include = (begin: number, end: number, offset: number) => {
    const low = Math.max(begin, wallStart - offset);
    const high = Math.min(end, wallEnd - offset);
    if (low >= high) return;
    first = Math.min(first, low);
    last = Math.max(last, high - 1);
  };
  try {
    const offsetAt = offsetReader(zone);
    let begin = wallStart - DAY;
    let offset = offsetAt(begin);
    const limit = wallEnd + DAY;
    for (let probe = begin + DAY / 2; probe <= limit; probe += DAY / 2) {
      const after = offsetAt(probe);
      if (after === offset) continue;
      let low = probe - DAY / 2;
      let high = probe;
      while (high - low > 1) {
        const mid = low + Math.floor((high - low) / 2);
        if (offsetAt(mid) === offset) low = mid;
        else high = mid;
      }
      include(begin, high, offset);
      begin = high;
      offset = after;
    }
    include(begin, limit, offset);
  } catch { return null; }
  const timestamp = edge === 'end' ? last : first;
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
}

/** Calendar fields for local-Date-based view navigation and preset callbacks. */
export function calendarAnchor(instant: Date, zone: string): Date {
  if (!zone) return instant;
  try {
    const timestamp = instant.getTime();
    const wall = new Date(timestamp + offsetReader(zone)(timestamp));
    const clock = localDate(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
    clock.setHours(wall.getUTCHours(), wall.getUTCMinutes(), wall.getUTCSeconds(), wall.getUTCMilliseconds());
    return clock;
  } catch { return instant; }
}

export function calendarDayOf(instant: Date | null | undefined, zone: string): string {
  if (!isDateObject(instant)) return '';
  return zone ? instantToZonedDate(instant, zone) ?? '' : formatISO(new Date(Date.prototype.getTime.call(instant)));
}

export function calendarDayInstant(iso: string, zone: string, edge: 'start' | 'end' = 'start'): Date | null {
  return zone ? zonedDateToInstant(iso, zone, edge) : parseISO(iso);
}

export function calendarRangeValue(range: { from: Date | null; to: Date | null }, zone: string): string {
  const from = calendarDayOf(range?.from, zone);
  const to = calendarDayOf(range?.to, zone);
  if (!from || !to) return from;
  return from <= to ? from + '/' + to : to + '/' + from;
}
