import { formatIsoDate, parseIsoDate, utcDate } from '../../../internal/calendar-date.js';

/** How long one period of `<lr-period-picker>` is. */
export type LyraPeriodGranularity = 'all' | 'year' | 'month' | 'week' | 'day' | 'custom';

/** Every granularity, in the default menu order. */
export const LYRA_PERIOD_GRANULARITIES: readonly LyraPeriodGranularity[] = Object.freeze([
  'all',
  'year',
  'month',
  'week',
  'day',
  'custom',
]);

/**
 * A reporting period: its granularity and its inclusive first and last day as ISO `YYYY-MM-DD`.
 * `start` and `end` are `null` only for an `all` period with no matching `min`/`max` bound.
 */
export interface LyraPeriod {
  readonly granularity: LyraPeriodGranularity;
  readonly start: string | null;
  readonly end: string | null;
}

const DAY_MS = 86_400_000;
const ALL: LyraPeriod = Object.freeze({ granularity: 'all', start: null, end: null });
const YEAR = /^\d{4}$/;
const MONTH = /^(\d{4})-(\d{2})$/;
const ALIASES: Readonly<Record<string, LyraPeriodGranularity>> = Object.freeze({
  all: 'all',
  year: 'year',
  yearly: 'year',
  month: 'month',
  monthly: 'month',
  week: 'week',
  weekly: 'week',
  day: 'day',
  daily: 'day',
  custom: 'custom',
  range: 'custom',
});

function granularityAlias(text: string): LyraPeriodGranularity | undefined {
  const key = text.trim().toLowerCase();
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : undefined;
}

/** @internal Days since 1970-01-01 of an ISO day, or `undefined` when it is not a real calendar day. */
export function isoDayNumber(iso: string): number | undefined {
  const parts = parseIsoDate(iso);
  return parts ? utcDate(parts.y, parts.m - 1, parts.d).getTime() / DAY_MS : undefined;
}

/** @internal The ISO day `days` after 1970-01-01, or `null` outside the supported years 0000-9999. */
export function isoDayFromNumber(days: number): string | null {
  if (!Number.isFinite(days)) return null;
  const date = new Date(days * DAY_MS);
  const year = date.getUTCFullYear();
  // Beyond the Date range the instant is invalid and every field reads NaN.
  if (!Number.isInteger(year) || year < 0 || year > 9999) return null;
  return formatIsoDate(year, date.getUTCMonth() + 1, date.getUTCDate());
}

/** Weekday (0 = Sunday … 6 = Saturday) of a day number; 1970-01-01 was a Thursday. */
function weekday(days: number): number {
  return (((days + 4) % 7) + 7) % 7;
}

function freeze(granularity: LyraPeriodGranularity, start: string | null, end: string | null): LyraPeriod | null {
  return start && end ? Object.freeze({ granularity, start, end }) : null;
}

function yearPeriod(year: number): LyraPeriod | null {
  if (year < 0 || year > 9999) return null;
  return freeze('year', formatIsoDate(year, 1, 1), formatIsoDate(year, 12, 31));
}

function monthPeriod(year: number, month: number): LyraPeriod | null {
  const total = year * 12 + month - 1;
  const y = Math.floor(total / 12);
  const m = total - y * 12 + 1;
  if (y < 0 || y > 9999) return null;
  const last = utcDate(y, m, 0).getUTCDate();
  return freeze('month', formatIsoDate(y, m, 1), formatIsoDate(y, m, last));
}

const FIRST_DAY = utcDate(0, 0, 1).getTime() / DAY_MS;
const LAST_DAY = utcDate(9999, 11, 31).getTime() / DAY_MS;

/** The week containing day number `days`, starting on `firstDayOfWeek` (0 = Sunday). A week that
 *  crosses a limit of the supported years keeps its days inside, as the calendar grid selects it. */
function weekPeriod(days: number, firstDayOfWeek: number): LyraPeriod | null {
  const start = days - ((weekday(days) - firstDayOfWeek + 7) % 7);
  if (start > LAST_DAY || start + 6 < FIRST_DAY) return null;
  return freeze('week', isoDayFromNumber(Math.max(start, FIRST_DAY)), isoDayFromNumber(Math.min(start + 6, LAST_DAY)));
}

function normalizeFirstDay(value: number): number {
  return Number.isFinite(value) ? ((Math.trunc(value) % 7) + 7) % 7 : 0;
}

/** First day of a `YYYY`, `YYYY-MM` or `YYYY-MM-DD` text, as a day number. */
function leadingDay(text: string): number | undefined {
  if (YEAR.test(text)) return isoDayNumber(`${text}-01-01`);
  if (MONTH.test(text)) return isoDayNumber(`${text}-01`);
  return isoDayNumber(text);
}

function periodFromBody(
  granularity: Exclude<LyraPeriodGranularity, 'all'>,
  body: string,
  firstDayOfWeek: number,
): LyraPeriod | null {
  const [first = '', second, ...rest] = body.split('/').map((part) => part.trim());
  if (rest.length > 0) return null;
  if (granularity === 'custom') {
    const a = isoDayNumber(first);
    const b = isoDayNumber(second ?? first);
    if (a === undefined || b === undefined) return null;
    return freeze('custom', isoDayFromNumber(Math.min(a, b)), isoDayFromNumber(Math.max(a, b)));
  }
  // A coarser granularity reads the period containing a finer date; a week range keeps its start.
  if (second !== undefined && (granularity !== 'week' || isoDayNumber(second) === undefined)) return null;
  if (granularity === 'year') {
    const day = leadingDay(first);
    return day === undefined ? null : yearPeriod(Number(first.slice(0, 4)));
  }
  if (granularity === 'month') {
    if (YEAR.test(first) || leadingDay(first) === undefined) return null;
    return monthPeriod(Number(first.slice(0, 4)), Number(first.slice(5, 7)));
  }
  const day = isoDayNumber(first);
  if (day === undefined) return null;
  return granularity === 'week' ? weekPeriod(day, firstDayOfWeek) : freeze('day', first, first);
}

/**
 * Reads a period string: `all`, `year:2026`, `month:2026-11`, `week:2026-11-23`, `day:2026-11-30`
 * or `custom:2026-01-05/2026-03-01`.
 *
 * Lenient on input: surrounding whitespace and the prefix's case are ignored, `yearly`, `monthly`,
 * `weekly`, `daily` and `range` are accepted for the prefixes, a coarser prefix reads the period
 * containing a finer date (`year:2026-11-05`), a week reads the week containing any of its days
 * (starting on `firstDayOfWeek`, 0 = Sunday), reversed custom endpoints are swapped, and a bare
 * `2026`, `2026-11`, `2026-11-30` or `2026-01-05/2026-03-01` infers its granularity. Anything
 * else, including impossible dates, is `null`.
 */
export function parsePeriodValue(text: unknown, firstDayOfWeek = 0): LyraPeriod | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fdow = normalizeFirstDay(firstDayOfWeek);
  const colon = trimmed.indexOf(':');
  if (colon < 0) {
    if (trimmed.toLowerCase() === 'all') return ALL;
    if (trimmed.includes('/')) return periodFromBody('custom', trimmed, fdow);
    if (YEAR.test(trimmed)) return periodFromBody('year', trimmed, fdow);
    if (MONTH.test(trimmed)) return periodFromBody('month', trimmed, fdow);
    return periodFromBody('day', trimmed, fdow);
  }
  const granularity = granularityAlias(trimmed.slice(0, colon));
  const body = trimmed.slice(colon + 1).trim();
  if (!granularity) return null;
  if (granularity === 'all') return body ? null : ALL;
  return periodFromBody(granularity, body, fdow);
}

/** The canonical string of a period, or `''` for `null`. */
export function formatPeriodValue(period: LyraPeriod | null): string {
  if (!period) return '';
  const { granularity, start, end } = period;
  if (granularity === 'all') return 'all';
  if (!start || !end) return '';
  switch (granularity) {
    case 'year':
      return `year:${start.slice(0, 4)}`;
    case 'month':
      return `month:${start.slice(0, 7)}`;
    case 'custom':
      return `custom:${start}/${end}`;
    default:
      return `${granularity}:${start}`;
  }
}

/**
 * Reads a period object leniently: its granularity and `start` (plus `end` for `custom`) through
 * {@link parsePeriodValue}, so the result is always a whole, normalized period or `null`.
 */
export function normalizePeriod(value: unknown, firstDayOfWeek = 0): LyraPeriod | null {
  if (typeof value !== 'object' || value === null) return null;
  const { granularity: name, start, end } = value as Partial<Record<keyof LyraPeriod, unknown>>;
  const granularity = typeof name === 'string' ? granularityAlias(name) : undefined;
  if (granularity === 'all') return ALL;
  if (!granularity || typeof start !== 'string') return null;
  if (granularity === 'custom') {
    return typeof end === 'string' ? parsePeriodValue(`custom:${start}/${end}`, firstDayOfWeek) : null;
  }
  return parsePeriodValue(`${granularity}:${start}`, firstDayOfWeek);
}

/** @internal Inclusive length of a period in days, or `undefined` for an open or `null` period. */
export function periodLengthDays(period: LyraPeriod | null): number | undefined {
  const start = period?.start ? isoDayNumber(period.start) : undefined;
  const end = period?.end ? isoDayNumber(period.end) : undefined;
  return start === undefined || end === undefined ? undefined : end - start + 1;
}

/**
 * The period `steps` periods away: a year, month, week or day per step, and a custom range by its
 * own inclusive length in days. `all`, `null` and a result outside years 0000-9999 are `null`.
 */
export function shiftPeriod(period: LyraPeriod | null, steps: number, firstDayOfWeek = 0): LyraPeriod | null {
  if (!period || period.granularity === 'all' || !period.start || !Number.isInteger(steps)) return null;
  const start = isoDayNumber(period.start);
  if (start === undefined) return null;
  const year = Number(period.start.slice(0, 4));
  switch (period.granularity) {
    case 'year':
      return yearPeriod(year + steps);
    case 'month':
      return monthPeriod(year, Number(period.start.slice(5, 7)) + steps);
    case 'week':
      return weekPeriod(start + 7 * steps, normalizeFirstDay(firstDayOfWeek));
    case 'day': {
      const day = isoDayFromNumber(start + steps);
      return freeze('day', day, day);
    }
    default: {
      const length = periodLengthDays(period);
      if (length === undefined) return null;
      return freeze('custom', isoDayFromNumber(start + length * steps), isoDayFromNumber(start + length * (steps + 1) - 1));
    }
  }
}
