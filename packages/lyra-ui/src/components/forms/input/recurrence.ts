import { offsetReader } from '../../../internal/zoned-calendar-day.js';
import { utcDate } from '../../../internal/calendar-date.js';
import { getDateTimeFormat, getDisplayNames, getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';

const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const WEEKDAYS = 'SUN MON TUE WED THU FRI SAT'.split(' ');
export const MAX_PREVIEW_COUNT = 10;
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

interface Field {
  values: number[];
  wildcard: boolean;
}

interface Schedule {
  minute: Field;
  hour: Field;
  day: Field;
  month: Field;
  weekday: Field;
}

function field(text: string, min: number, max: number, names?: string[]): Field | undefined {
  const values = new Set<number>();
  const endpoint = (token: string): number => {
    if (/^\d+$/.test(token)) return Number(token);
    const index = names?.indexOf(token.toUpperCase()) ?? -1;
    return index < 0 ? NaN : min + index;
  };
  for (const item of text.split(',')) {
    const match = /^(\*|[A-Za-z]+|\d+)(?:-([A-Za-z]+|\d+))?(?:\/(\d+))?$/.exec(item);
    if (!match || (match[1] === '*' && match[2])) return undefined;
    const start = match[1] === '*' ? min : endpoint(match[1]!);
    const end = match[2] ? endpoint(match[2]) : match[1] === '*' || match[3] ? max : start;
    const step = Number(match[3] ?? 1);
    if (!Number.isSafeInteger(step) || step < 1 || !(min <= start && start <= end && end <= max)) return undefined;
    for (let n = start; n <= end; n += step) values.add(names === WEEKDAYS && n === 7 ? 0 : n);
  }
  return { values: [...values].sort((a, b) => a - b), wildcard: text.startsWith('*') };
}

export function parseRecurrence(expression: string): Schedule | undefined {
  if (typeof expression !== 'string' || expression.length > 512) return undefined;
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return undefined;
  const minute = field(fields[0]!, 0, 59);
  const hour = field(fields[1]!, 0, 23);
  const day = field(fields[2]!, 1, 31);
  const month = field(fields[3]!, 1, 12, MONTHS);
  const weekday = field(fields[4]!, 0, 7, WEEKDAYS);
  return minute && hour && day && month && weekday ? { minute, hour, day, month, weekday } : undefined;
}

/** Describes a five-field cron expression using localized times, field names and calendar names. */
export function describeRecurrence(expression: string, locale: string): string {
  const schedule = parseRecurrence(expression);
  if (!schedule) return '';
  const { minute, hour, day, month, weekday } = schedule;
  const names = getDisplayNames(locale, { type: 'dateTimeField' });
  const list = getListFormat(locale, { style: 'short', type: 'unit' });
  const numbers = getNumberFormat(locale);
  const describeField = (key: string, values: number[]) =>
    `${names.of(key)}: ${list.format(values.map(n => numbers.format(n)))}`;
  const sections: string[] = [];
  if (hour.values.length === 24 && minute.values.length === 1) {
    sections.push(getNumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'long' }).format(1));
  } else if (hour.values.length === 1 && day.values.length === 31 && weekday.values.length === 7 && month.values.length === 12) {
    sections.push(getNumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(1));
  }
  if (hour.values.length === 1 && minute.values.length === 1) {
    const time = utcDate(2023);
    time.setUTCHours(hour.values[0]!, minute.values[0]!);
    sections.push(getDateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(time));
  } else {
    if (hour.values.length < 24) sections.push(describeField('hour', hour.values));
    if (minute.values.length < 60) sections.push(describeField('minute', minute.values));
    else sections.push(getNumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(1));
  }
  if (month.values.length < 12) {
    const fmt = getDateTimeFormat(locale, { month: 'long', calendar: 'gregory', timeZone: 'UTC' });
    sections.push(list.format(month.values.map(m => fmt.format(utcDate(2023, m - 1)))));
  }
  const days: string[] = [];
  if (day.values.length < 31 || !day.wildcard && !weekday.wildcard) days.push(describeField('day', day.values));
  if (weekday.values.length < 7 || !day.wildcard && !weekday.wildcard) {
    const fmt = getDateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
    days.push(list.format(weekday.values.map(w => fmt.format(utcDate(2023, 0, w + 1)))));
  }
  if (days.length) sections.push(getListFormat(locale, { type: day.wildcard || weekday.wildcard ? 'conjunction' : 'disjunction' }).format(days));
  return sections.join(' · ');
}

export function recurrenceZone(timeZone: string): ((timestamp: number) => number) | undefined {
  if (typeof timeZone !== 'string' || !timeZone) return undefined;
  try {
    return offsetReader(timeZone);
  } catch {
    return undefined;
  }
}

/** Searches matching calendar days, skipping nonexistent local times and retaining both repeated instants. */
export function nextRecurrences(expression: string, timeZone: string, after: Date, count: number): Date[] {
  const schedule = parseRecurrence(expression);
  const zone = recurrenceZone(timeZone);
  const limit = finiteCount(count, 0, MAX_PREVIEW_COUNT);
  const start = after.getTime();
  if (!schedule || !zone || !Number.isFinite(start) || !limit) return [];
  const { minute, hour, month, day, weekday } = schedule;
  const localStart = Math.floor((start + zone(start)) / DAY) * DAY;
  const occurrences: Date[] = [];
  // Eight years span even the leap-day gap at a non-leap century.
  let horizon = localStart + 366 * 8 * DAY;
  for (let midnight = localStart; midnight <= horizon; midnight += DAY) {
    if (midnight + 2 * DAY > 8.64e15 || midnight - DAY < -8.64e15) break;
    const date = new Date(midnight);
    if (!month.values.includes(date.getUTCMonth() + 1)) continue;
    const dom = day.values.includes(date.getUTCDate());
    const dow = weekday.values.includes(date.getUTCDay());
    if (!(day.wildcard || weekday.wildcard ? dom && dow : dom || dow)) continue;
    // A local day spans UTC instants from `midnight - 14h` to `midnight + 36h` (UTC-12): sampling
    // through `midnight + 2 * DAY` catches an evening transition in a negative-offset zone, which
    // happens after `midnight + DAY`. Every candidate is verified against its own instant below.
    const offsets = new Set([zone(midnight - DAY), zone(midnight), zone(midnight + DAY), zone(midnight + 2 * DAY)]);
    const matches: number[] = [];
    for (const offset of offsets) {
      let found = 0;
      for (const h of hour.values) {
        for (const m of minute.values) {
          const instant = midnight + (60 * h + m) * MINUTE - offset;
          if (instant <= start || (offsets.size > 1 && zone(instant) !== offset)) continue;
          matches.push(instant);
          if (++found === limit) break;
        }
        if (found === limit) break;
      }
    }
    for (const instant of matches.sort((a, b) => a - b)) {
      occurrences.push(new Date(instant));
      if (occurrences.length === limit) return occurrences;
    }
    if (matches.length) horizon = midnight + 366 * 8 * DAY;
  }
  return occurrences;
}
