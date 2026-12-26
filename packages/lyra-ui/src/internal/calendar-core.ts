import { getDateTimeFormat } from './intl-cache.js';
import { formatIsoDate, localDate, parseIsoDate } from './calendar-date.js';

export { localDate, utcDate } from './calendar-date.js';

export type WeekdayFormat = 'narrow' | 'short' | 'long';
export type CalendarMode = 'single' | 'range';

/** Normalize an untyped calendar count to the supported one- or two-month range. */
export function normalizeCalendarMonths(value: unknown): 1 | 2 {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(2, Math.max(1, Math.trunc(numeric))) as 1 | 2;
}

/** Normalize an untyped weekday format before passing it to `Intl.DateTimeFormat`. */
export function normalizeWeekdayFormat(value: unknown): WeekdayFormat {
  return value === 'narrow' || value === 'long' ? value : 'short';
}

/** Normalize an untyped picker mode to the single-date default. */
export function normalizeCalendarMode(value: unknown): CalendarMode {
  return value === 'range' ? 'range' : 'single';
}

/**
 * Construct a date formatter while treating a malformed runtime locale as
 * the platform default. Attribute values and JavaScript property writes are
 * not constrained by TypeScript's declarations, so they must not be allowed
 * to turn a calendar render into a `RangeError`.
 */
export function dateTimeFormat(
  locale: unknown,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  try {
    return getDateTimeFormat(typeof locale === 'string' && locale ? locale : undefined, {
      calendar: 'gregory',
      ...options,
    });
  } catch {
    return getDateTimeFormat(undefined, { calendar: 'gregory', ...options });
  }
}

/** Parse `YYYY-MM-DD` (surrounding whitespace ignored) into a local Date, or null if invalid. */
export function parseISO(s: string): Date | null {
  const parts = s ? parseIsoDate(s.trim()) : undefined;
  if (!parts) return null;
  return localDate(parts.y, parts.m - 1, parts.d);
}

/** Format a supported Date as local `YYYY-MM-DD`, or an empty string outside years 0000–9999. */
export function formatISO(d: Date): string {
  if (!Number.isFinite(d.getTime()) || d.getFullYear() < 0 || d.getFullYear() > 9999) return '';
  return formatIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** First day of the month `n` months from `d`. */
export function addMonths(d: Date, n: number): Date {
  return localDate(d.getFullYear(), d.getMonth() + n, 1);
}

/**
 * `d` shifted by `n` months, keeping the same day-of-month unless the target
 * month is shorter, in which case the day is clamped to that month's last
 * day. Plain `new Date(year, month + n, d.getDate())` construction instead
 * overflows a too-large day-of-month into the *following* month (e.g. Jan 31
 * + 1 month rolls into March, skipping February entirely) because the Date
 * constructor normalizes out-of-range day components rather than clamping
 * them.
 */
export function addMonthsClampingDay(d: Date, n: number): Date {
  const targetMonth = d.getMonth() + n;
  const lastDayOfTargetMonth = localDate(d.getFullYear(), targetMonth + 1, 0).getDate();
  return localDate(d.getFullYear(), targetMonth, Math.min(d.getDate(), lastDayOfTargetMonth));
}

export function clampDate(d: Date, min: Date | null, max: Date | null): Date {
  if (min && d < min) return min;
  if (max && d > max) return max;
  return d;
}

/**
 * A 6×7 grid of Dates covering the given month, week-aligned to `firstDayOfWeek`
 * (0=Sunday … 6=Saturday). Includes leading/trailing days from adjacent months.
 */
export function monthMatrix(year: number, month: number, firstDayOfWeek = 0): Date[][] {
  const first = localDate(year, month, 1);
  const offset = (first.getDay() - firstDayOfWeek + 7) % 7;
  const weeks: Date[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: Date[] = [];
    for (let d = 0; d < 7; d++) {
      row.push(localDate(year, month, 1 - offset + w * 7 + d));
    }
    weeks.push(row);
  }
  return weeks;
}

const WEEKDAY_LABELS_CACHE_LIMIT = 64;
const MONTH_TITLE_CACHE_LIMIT = 128;
const weekdayLabelsMemo = new Map<string, readonly string[]>();
const monthTitleMemo = new Map<string, string>();
let cachedDateTimeFormatCtor: unknown;

function readBoundedLru<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value !== undefined) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

function writeBoundedLru<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function syncDateTimeFormatCache(): void {
  const ctor = Intl.DateTimeFormat;
  if (ctor !== cachedDateTimeFormatCtor) {
    cachedDateTimeFormatCtor = ctor;
    weekdayLabelsMemo.clear();
    monthTitleMemo.clear();
  }
}

/** Localized weekday header labels, ordered from `firstDayOfWeek`. */
export function weekdayLabels(firstDayOfWeek = 0, format: WeekdayFormat = 'short', locale?: string): string[] {
  syncDateTimeFormatCache();
  const numericFirstDay = Number(firstDayOfWeek);
  const start = Number.isFinite(numericFirstDay)
    ? ((Math.trunc(numericFirstDay) % 7) + 7) % 7
    : 0;
  const normalizedFormat = normalizeWeekdayFormat(format);
  const localeKey = typeof locale === 'string' && locale ? locale : '';
  const cacheKey = `${localeKey}\u001f${normalizedFormat}`;
  let base = readBoundedLru(weekdayLabelsMemo, cacheKey);
  if (!base) {
    const fmt = dateTimeFormat(locale, { weekday: normalizedFormat });
    const computed: string[] = [];
    // 2021-08-01 is a Sunday, so index i maps cleanly to a weekday.
    for (let day = 0; day < 7; day++) {
      computed.push(fmt.format(new Date(2021, 7, 1 + day)));
    }
    base = Object.freeze(computed);
    if (cacheKey.length <= 512) {
      writeBoundedLru(weekdayLabelsMemo, cacheKey, base, WEEKDAY_LABELS_CACHE_LIMIT);
    }
  }
  return start === 0 ? [...base] : [...base.slice(start), ...base.slice(0, start)];
}

/** Localized "Month YYYY" title. */
export function monthTitle(year: number, month: number, locale?: string): string {
  syncDateTimeFormatCache();
  const localeKey = typeof locale === 'string' && locale ? locale : '';
  const date = localDate(year, month, 1);
  const key = `${localeKey}\u001f${date.getFullYear()}\u001f${date.getMonth()}`;
  const cached = readBoundedLru(monthTitleMemo, key);
  if (cached !== undefined) return cached;
  const formatted = dateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
  if (key.length <= 512) {
    writeBoundedLru(monthTitleMemo, key, formatted, MONTH_TITLE_CACHE_LIMIT);
  }
  return formatted;
}

const FDOW: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/**
 * `Intl.Locale`'s week-info surface, still shifting between runtimes: some
 * expose it as a `weekInfo` accessor, others as a `getWeekInfo()` method;
 * `firstDay` is ISO-numbered (1=Monday …
 * 7=Sunday), unlike this module's own 0=Sunday … 6=Saturday convention.
 *
 * Intentionally NOT `extends Intl.Locale`: some TypeScript/lib.dom versions
 * type the ambient `Intl.Locale.getWeekInfo` as a required, non-optional
 * method, and an optional override of a required base member is an invalid
 * interface extension (TS2430). An intersection with a plain `Intl.Locale`
 * avoids overriding any base member.
 */
type LocaleWithWeekInfo = Intl.Locale & {
  weekInfo?: { firstDay: number; weekend?: readonly number[] };
  getWeekInfo?: () => { firstDay: number; weekend?: readonly number[] };
};

interface LocaleWeekInfoEntry {
  readonly firstDay: number | null;
  readonly weekend: readonly number[];
}

const DEFAULT_WEEKEND: readonly number[] = Object.freeze([6, 0]);
const EMPTY_WEEK_INFO: LocaleWeekInfoEntry = Object.freeze({ firstDay: null, weekend: DEFAULT_WEEKEND });
const WEEK_INFO_CACHE_LIMIT = 256;
const NATIVE_FIRST_DAY: Readonly<Record<string, number>> = {
  en: 0, 'en-us': 0, ja: 0, 'ja-jp': 0, ko: 0, 'ko-kr': 0,
  'en-gb': 1, fr: 1, 'fr-fr': 1, de: 1, 'de-de': 1, es: 1, 'es-es': 1, it: 1, 'it-it': 1, nl: 1, 'nl-nl': 1,
};

const hookOf = (proto: object | undefined, name: 'weekInfo' | 'getWeekInfo'): unknown => {
  const desc = proto ? Object.getOwnPropertyDescriptor(proto, name) : undefined;
  return desc?.get ?? desc?.value;
};

const INITIAL_LOCALE_CTOR: unknown = Intl.Locale;
const INITIAL_WEEK_INFO: unknown = hookOf(Intl.Locale?.prototype as object | undefined, 'weekInfo');
const INITIAL_GET_WEEK_INFO: unknown = hookOf(Intl.Locale?.prototype as object | undefined, 'getWeekInfo');

const weekInfoMemo = new Map<string, LocaleWeekInfoEntry>();
let cachedLocaleCtor: unknown = INITIAL_LOCALE_CTOR;
let cachedWeekInfo: unknown = INITIAL_WEEK_INFO;
let cachedGetWeekInfo: unknown = INITIAL_GET_WEEK_INFO;

function resolveLocaleWeekInfo(locale: string): LocaleWeekInfoEntry {
  const ctor = Intl.Locale;
  const proto = ctor?.prototype as object | undefined;
  const weekInfo = hookOf(proto, 'weekInfo');
  const getWeekInfo = hookOf(proto, 'getWeekInfo');
  if (ctor !== cachedLocaleCtor || weekInfo !== cachedWeekInfo || getWeekInfo !== cachedGetWeekInfo) {
    cachedLocaleCtor = ctor;
    cachedWeekInfo = weekInfo;
    cachedGetWeekInfo = getWeekInfo;
    weekInfoMemo.clear();
  }
  if (!weekInfo && !getWeekInfo) return EMPTY_WEEK_INFO;
  if (
    ctor === INITIAL_LOCALE_CTOR &&
    weekInfo === INITIAL_WEEK_INFO &&
    getWeekInfo === INITIAL_GET_WEEK_INFO &&
    Object.hasOwn(NATIVE_FIRST_DAY, locale)
  ) {
    return { firstDay: NATIVE_FIRST_DAY[locale]!, weekend: DEFAULT_WEEKEND };
  }
  const cached = readBoundedLru(weekInfoMemo, locale);
  if (cached !== undefined) return cached;
  let entry = EMPTY_WEEK_INFO;
  try {
    const l = new Intl.Locale(locale) as LocaleWithWeekInfo;
    const info = l.weekInfo ?? l.getWeekInfo?.();
    const firstDay = info?.firstDay ? info.firstDay % 7 : null; // ISO 1-7 (Mon-Sun) -> 0-6 (Sun-Sat)
    const rawWeekend = info?.weekend;
    let weekend = DEFAULT_WEEKEND;
    if (Array.isArray(rawWeekend)) {
      const days = rawWeekend
        .filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7)
        .map((day) => day % 7);
      if (days.length && days.length < 7) weekend = Object.freeze(days);
    }
    entry = Object.freeze({ firstDay, weekend });
  } catch { /* fall through to default */ }
  if (locale.length <= 512) {
    writeBoundedLru(weekInfoMemo, locale, entry, WEEK_INFO_CACHE_LIMIT);
  }
  return entry;
}

/** Locale-derived first day of week (0=Sunday … 6=Saturday), or null if unsupported. */
function localeFirstDayOfWeek(locale: string): number | null {
  const key = locale.trim().toLowerCase();
  return key ? resolveLocaleWeekInfo(key).firstDay : null;
}

/**
 * Weekend days (0=Sunday … 6=Saturday) of `locale` from `Intl.Locale`'s week info, or Saturday
 * and Sunday when the runtime has no week info for it.
 */
export function localeWeekend(locale?: string): readonly number[] {
  return resolveLocaleWeekInfo((locale ?? '').trim().toLowerCase() || 'en').weekend;
}

/**
 * Resolve a `first-day-of-week` attribute (name or 'auto') to a 0–6 index.
 * `'auto'` derives the answer from `locale` via `Intl.Locale`'s week-info
 * when the runtime supports it, falling back to Sunday otherwise.
 */
export function resolveFirstDayOfWeek(value: string, locale?: string): number {
  if (!value || value === 'auto') {
    const derived = typeof locale === 'string' && locale ? localeFirstDayOfWeek(locale) : null;
    return derived ?? 0;
  }
  if (typeof value !== 'string') return 0;
  const name = value.toLowerCase();
  if (!Object.hasOwn(FDOW, name)) return 0;
  return FDOW[name]!;
}
