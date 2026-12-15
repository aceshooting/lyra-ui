import { formatIsoDate, parseIsoDate, utcDate } from './calendar-date.js';
import { getCollectionDateTime } from './collection-snapshot.js';
import { offsetReader } from './zoned-calendar-day.js';

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;
const MAX_VALID_DATE_MS = 8_640_000_000_000_000;

function isValidInstant(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_VALID_DATE_MS;
}

/** UTC offset in milliseconds of an instant in one calendar zone. */
export type ZoneOffset = (instant: number) => number;

const localOffset: ZoneOffset = instant => {
  if (!isValidInstant(instant)) return 0;
  const minutes = new Date(instant).getTimezoneOffset();
  return Number.isFinite(minutes) ? -minutes * MINUTE_MS + 0 : 0;
};

/**
 * The offset reader for an IANA zone name, or for the runtime's local zone when `zone` is empty
 * or not a zone the runtime knows.
 */
export function zoneOffsetReader(zone: unknown): ZoneOffset {
  if (typeof zone !== 'string' || !zone.trim()) return localOffset;
  try {
    const read = offsetReader(zone.trim());
    read(0);
    // A historical offset can fail to parse for one instant; fall back to local time for it.
    return instant => {
      if (!isValidInstant(instant)) return 0;
      try {
        const delta = read(instant);
        return Number.isFinite(delta) ? delta : localOffset(instant);
      } catch {
        return localOffset(instant);
      }
    };
  } catch {
    return localOffset;
  }
}

/** Wall-clock milliseconds of an instant: its civil fields read as if they were UTC. */
export function wallOf(instant: number, offset: ZoneOffset): number {
  if (!Number.isFinite(instant)) return 0;
  let delta: number;
  try {
    delta = offset(instant);
  } catch {
    return instant;
  }
  if (!Number.isFinite(delta)) return instant;
  const wall = instant + delta;
  return Number.isFinite(wall) ? wall : instant;
}

/**
 * The instant showing `wall` on the zone's clocks. A wall time repeated by a backward transition
 * resolves to the earlier instant; a wall time skipped by a forward transition resolves to the
 * transition itself, the first instant whose clock reads later than `wall`. The mapping never
 * decreases: a later wall time never resolves to an earlier instant.
 */
export function wallToInstant(wall: number, offset: ZoneOffset): number {
  const before = offset(wall - DAY_MS);
  const after = offset(wall + DAY_MS);
  const candidates = [wall - before, wall - after, wall - offset(wall)];
  let best: number | undefined;
  for (const candidate of candidates) {
    if (candidate + offset(candidate) !== wall) continue;
    if (best === undefined || candidate < best) best = candidate;
  }
  if (best !== undefined) return best;
  // A skipped wall time: binary-search the transition between the instants just before and after.
  let low = Math.min(...candidates);
  let high = Math.max(...candidates);
  if (wallOf(high, offset) < wall) high += DAY_MS;
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (wallOf(middle, offset) >= wall) high = middle;
    else low = middle;
  }
  return high;
}

/** Whole civil-day number (days since 1970-01-01) containing a wall-clock time. */
export function wallDay(wall: number): number {
  return Math.floor(wall / DAY_MS);
}

/** The ISO `YYYY-MM-DD` of a civil-day number, or an empty string outside years 0000–9999. */
export function dayToIso(day: number): string {
  const date = new Date(day * DAY_MS);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year) || year < 0 || year > 9999) return '';
  return formatIsoDate(year, date.getUTCMonth() + 1, date.getUTCDate());
}

/** The civil-day number of a strict ISO `YYYY-MM-DD` day, or undefined. */
export function isoToDay(iso: string): number | undefined {
  const parts = parseIsoDate(iso.trim());
  return parts ? Math.round(utcDate(parts.y, parts.m - 1, parts.d).getTime() / DAY_MS) : undefined;
}

/** Weekday of a civil-day number, 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

/** A `Date` whose UTC calendar fields match a civil-day number; format it with `timeZone: 'UTC'`. */
export function dayToUtcDate(day: number): Date {
  return new Date(day * DAY_MS);
}

/** One parsed event time: a civil day, or an instant. */
export type EventTime =
  | { readonly kind: 'day'; readonly day: number }
  | { readonly kind: 'instant'; readonly instant: number };

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

function parseDateTime(text: string, offset: ZoneOffset): number | undefined {
  const match = DATE_TIME.exec(text);
  if (!match) return undefined;
  const day = parseIsoDate(`${match[1]}-${match[2]}-${match[3]}`);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);
  if (!day || hour > 24 || minute > 59 || second > 59 || (hour === 24 && (minute || second || match[7]))) return undefined;
  const millis = match[7] ? Number(`0.${match[7]}`) * 1000 : 0;
  const wall = utcDate(day.y, day.m - 1, day.d).getTime() + ((hour * 60 + minute) * 60 + second) * 1000 + Math.floor(millis);
  const zone = match[8];
  if (!zone) return wallToInstant(wall, offset);
  if (zone === 'Z' || zone === 'z') return wall;
  const sign = zone[0] === '-' ? -1 : 1;
  const digits = zone.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2) || 0);
  if (hours > 23 || minutes > 59) return undefined;
  return wall - sign * (hours * 60 + minutes) * MINUTE_MS;
}

/**
 * Parses one event time. Accepted: a `YYYY-MM-DD` day, an ISO date-time (a zone-less one is a
 * wall time in `offset`'s zone; `Z` or a numeric offset makes it an instant), a finite epoch
 * millisecond number, or a valid `Date`. Anything else is undefined.
 */
export function parseEventTime(value: unknown, offset: ZoneOffset): EventTime | undefined {
  if (typeof value === 'string') {
    const text = value.trim();
    const day = isoToDay(text);
    if (day !== undefined) return { kind: 'day', day };
    const instant = parseDateTime(text, offset);
    return instant === undefined || !isValidInstant(instant) ? undefined : { kind: 'instant', instant };
  }
  if (typeof value === 'number') return isValidInstant(value) ? { kind: 'instant', instant: value } : undefined;
  if (value === null || typeof value !== 'object') return undefined;
  const instant = getCollectionDateTime(value);
  return instant !== undefined && isValidInstant(instant) ? { kind: 'instant', instant } : undefined;
}

/** The local-zone ISO day of an event `date`, or undefined; `lr-calendar`'s day bucketing. */
export function eventLocalIsoDay(value: unknown): string | undefined {
  const time = parseEventTime(value, localOffset);
  if (!time) return undefined;
  const iso = dayToIso(time.kind === 'day' ? time.day : wallDay(wallOf(time.instant, localOffset)));
  return iso || undefined;
}
