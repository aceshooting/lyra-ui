import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { calendarRangeValue } from '../../../internal/zoned-calendar-day.js';
import { formatISO, parseISO, utcDate } from './calendar-core.js';

export function isSafeArray(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/** Returns a fresh local Date using the native Date slot, never an overridable instance method. */
export function copyNativeDate(value: unknown): Date | null {
  if (value === null || typeof value !== 'object') return null;
  try {
    const epoch = Date.prototype.getTime.call(value);
    return Number.isFinite(epoch) ? new Date(epoch) : null;
  } catch {
    return null;
  }
}

/**
 * Canonical `from/to` value of a `valueAsRange` assignment in `zone` (browser-local when empty).
 * Reversed days swap; an endpoint outside years 0000-9999 or not a real `Date` is dropped, so the
 * value never carries an empty side; a range object whose fields throw clears the value.
 */
export function dateRangeValue(next: unknown, zone: string): string {
  if (next === null || typeof next !== 'object') return '';
  let from: unknown;
  let to: unknown;
  try {
    ({ from, to } = next as { from?: unknown; to?: unknown });
  } catch {
    return '';
  }
  return calendarRangeValue({ from: from as Date | null, to: to as Date | null }, zone);
}

/** A disabled-date assignment cannot turn a month render into an unbounded proxy walk. */
const MAX_DISABLED_DATE_ENTRIES = 10_000;

/** Pushes the key of one disabled-date entry; dates outside years 0000-9999 have none. */
function pushDisabledKey(dates: string[], date: Date | null): void {
  if (!date) return;
  const key = formatISO(date);
  if (key) dates.push(key);
}

/**
 * ISO keys of a `disabledDates` value, capped at 10,000 entries for both the string and the array
 * form. Entries that are not real days in years 0000-9999 are skipped.
 */
export function projectDisabledDateKeys(value: unknown): readonly string[] {
  const dates: string[] = [];
  if (typeof value === 'string') {
    const token = /[^\s,]+/g;
    for (let scanned = 0; scanned < MAX_DISABLED_DATE_ENTRIES; scanned += 1) {
      const match = token.exec(value);
      if (!match) break;
      // A strict `YYYY-MM-DD` key is ten characters; never parse an oversized token.
      if (match[0].length === 10) pushDisabledKey(dates, parseISO(match[0]));
    }
    return Object.freeze(dates);
  }
  if (!isSafeArray(value)) return Object.freeze(dates);
  const length = readOwnArrayLength(value);
  if (length === undefined) return Object.freeze(dates);

  for (let index = 0; index < Math.min(length, MAX_DISABLED_DATE_ENTRIES); index += 1) {
    const entry = getOwnDataDescriptor(value, String(index));
    if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    pushDisabledKey(dates, typeof entry.value === 'string' ? parseISO(entry.value) : copyNativeDate(entry.value));
  }
  return Object.freeze(dates);
}

const WEEKDAY_NAMES: Readonly<Record<string, number>> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/** A weekday list names at most seven days; stop scanning a pathological value well past that. */
const MAX_DISABLED_WEEKDAY_TOKENS = 64;

/** Adds the weekday one token names (a name, an abbreviation, or a digit 0-6), if any. */
function addWeekdayToken(days: Set<number>, token: unknown): void {
  if (typeof token === 'number') {
    if (Number.isInteger(token) && token >= 0 && token <= 6) days.add(token);
    return;
  }
  if (typeof token !== 'string' || token.length > 9) return;
  const name = token.toLowerCase();
  if (Object.hasOwn(WEEKDAY_NAMES, name)) days.add(WEEKDAY_NAMES[name]!);
  else if (/^[0-6]$/.test(name)) days.add(Number(name));
}

/**
 * Weekday numbers (0 = Sunday) named by a `disabledDaysOfWeek` value: a comma- or
 * whitespace-separated string of names or digits, a single integer 0-6, or an array of either.
 * Any other value, including an object with its own `toString()`, disables no weekday.
 */
export function parseDisabledWeekdays(value: unknown): Set<number> {
  const days = new Set<number>();
  if (typeof value === 'number') {
    addWeekdayToken(days, value);
    return days;
  }
  if (typeof value === 'string') {
    const token = /[^\s,]+/g;
    for (let scanned = 0; scanned < MAX_DISABLED_WEEKDAY_TOKENS && days.size < 7; scanned += 1) {
      const match = token.exec(value);
      if (!match) break;
      addWeekdayToken(days, match[0]);
    }
    return days;
  }
  if (!isSafeArray(value)) return days;
  const length = readOwnArrayLength(value);
  if (length === undefined) return days;
  for (let index = 0; index < Math.min(length, MAX_DISABLED_WEEKDAY_TOKENS) && days.size < 7; index += 1) {
    const entry = getOwnDataDescriptor(value, String(index));
    if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    addWeekdayToken(days, entry.value);
  }
  return days;
}

/**
 * Calendar days from `from` to `to`, both included, DST-safe.
 */
export function inclusiveDayCount(from: Date, to: Date): number {
  const fromUtc = utcDate(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const toUtc = utcDate(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round(Math.abs(toUtc - fromUtc) / 86_400_000) + 1;
}
