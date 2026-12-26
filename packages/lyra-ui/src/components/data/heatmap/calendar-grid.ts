import { parseIsoDate as parseIsoDateParts, utcDate } from '../../../internal/calendar-date.js';
import { finiteCount } from '../../../internal/numbers.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { minMax } from './heatmap-scale.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';

export interface CalendarDay {
  /** ISO `yyyy-mm-dd` date identity. Invalid dates and later duplicate dates are omitted; the
   * first valid occurrence owns counts, scale, paint, selection, focus, and events. */
  date: string;
  value: number;
}

export interface CalendarCell {
  date: string;
  value: number;
  /** 0-based week column, counting from the grid's first (earliest-containing) anchor week — see `buildCalendarGrid()`'s `firstDayOfWeek` parameter. */
  week: number;
  /**
   * Day-of-week position within the row, relative to `firstDayOfWeek`: 0 for
   * the anchor weekday itself, up to 6 for the day immediately before it.
   * With the default `firstDayOfWeek` of 0, the rows run from Sunday to Saturday.
   */
  weekday: number;
}

const MS_PER_DAY = 86_400_000;
/** @internal Resource envelope for caller-owned calendar collections and their sparse date span. */
export const MAX_CALENDAR_INPUT_DAYS = 10_000;
/** @internal */
export const MAX_CALENDAR_WEEKS = 530;

/** Parses a `yyyy-mm-dd` string as UTC midnight, avoiding local-timezone day-boundary drift. */
export function parseIsoDate(iso: string): Date {
  // A leading gap before year 0000 has a signed ISO year.
  if (iso.startsWith('-') || iso.startsWith('+')) return new Date(`${iso}T00:00:00Z`);
  const parts = parseIsoDateParts(iso);
  return parts ? utcDate(parts.y, parts.m - 1, parts.d) : new Date(NaN);
}

/**
 * Lays `days` out onto a GitHub-style week grid, 7 rows deep. `days` need not
 * be sorted or contiguous; the grid spans from the earliest to the latest
 * date present, anchored at the `firstDayOfWeek`-weekday on/before the
 * earliest date (`firstDayOfWeek` is 0–6, Sunday-first by default — same
 * numbering as `CalendarCell.weekday`).
 *
 * Only real Gregorian days in strict YYYY-MM-DD form are admitted.
 *
 * `monthLabelText(jsMonth, year)` overrides the month label when it returns a string.
 */
export function buildCalendarGrid(
  days: readonly CalendarDay[],
  firstDayOfWeek = 0,
  monthLabelText?: (jsMonth: number, year: number) => string | undefined,
  locale?: string,
  maxCells = MAX_CALENDAR_INPUT_DAYS,
  newestWeeksFirst = false,
): {
  cells: CalendarCell[];
  weekCount: number;
  firstWeekStart: Date;
  monthLabels: { week: number; label: string }[];
  /** True when input cardinality or a sparse span exceeded the bounded projection. */
  truncated: boolean;
} {
  const limit = Math.max(1, Math.min(100_000, finiteCount(maxCells, MAX_CALENDAR_INPUT_DAYS)));
  const weekLimit = Math.max(1, Math.floor(MAX_CALENDAR_WEEKS * limit / MAX_CALENDAR_INPUT_DAYS));
  const own = (value: unknown, key: PropertyKey): unknown => {
    return value && typeof value === 'object' ? readOwnDataValue(value, key) : undefined;
  };
  const rawLength = own(days, 'length');
  const length = finiteCount(typeof rawLength === 'number' ? rawLength : 0, 0);
  const inputWasTruncated = length > limit;
  const parsedByDate = new Map<string, CalendarDay & { dateObj: Date }>();
  for (let index = 0; index < Math.min(length, limit); index++) {
    const day = own(days, String(index));
    const date = own(day, 'date');
    const value = own(day, 'value');
    if (typeof date !== 'string' || typeof value !== 'number' || parsedByDate.has(date)) continue;
    const parts = parseIsoDateParts(date);
    if (parts) parsedByDate.set(date, { date, value, dateObj: utcDate(parts.y, parts.m - 1, parts.d) });
  }
  const parsed = [...parsedByDate.values()];

  if (parsed.length === 0) {
    return {
      cells: [],
      weekCount: 0,
      firstWeekStart: new Date(0),
      monthLabels: [],
      truncated: inputWasTruncated,
    };
  }

  const timeBounds = minMax(parsed.map((d) => d.dateObj.getTime()))!;
  const min = new Date(timeBounds[0]);
  const daysBackToAnchor = (min.getUTCDay() - firstDayOfWeek + 7) % 7;
  const firstWeekStart = utcDate(min.getUTCFullYear(), min.getUTCMonth(), min.getUTCDate() - daysBackToAnchor);

  const projectedCells: CalendarCell[] = parsed.map((d) => {
    const weekday = (d.dateObj.getUTCDay() - firstDayOfWeek + 7) % 7;
    const daysSinceStart = Math.round((d.dateObj.getTime() - firstWeekStart.getTime()) / MS_PER_DAY);
    const week = Math.floor(daysSinceStart / 7);
    return { date: d.date, value: d.value, week, weekday };
  });
  const naturalWeekCount = minMax(projectedCells.map((c) => c.week))![1] + 1;
  const spanWasTruncated = naturalWeekCount > weekLimit;
  const weekCount = Math.min(naturalWeekCount, weekLimit);
  const offset = newestWeeksFirst ? naturalWeekCount - weekCount : 0;
  const cells = offset
    ? projectedCells.filter(cell => cell.week >= offset).map(cell => ({ ...cell, week: cell.week - offset }))
    : projectedCells.filter(cell => cell.week < weekCount);

  return {
    cells,
    weekCount,
    firstWeekStart: offset ? new Date(firstWeekStart.getTime() + offset * 7 * MS_PER_DAY) : firstWeekStart,
    monthLabels: calendarMonthLabels(cells, monthLabelText, locale),
    truncated: inputWasTruncated || spanWasTruncated,
  };
}

export function recentCalendarWeeks(
  grid: ReturnType<typeof buildCalendarGrid>,
  weekCount: number,
  monthLabelText?: (jsMonth: number, year: number) => string | undefined,
  locale?: string,
): ReturnType<typeof buildCalendarGrid> {
  const offset = grid.weekCount - weekCount;
  if (offset <= 0) return grid;
  const cells = grid.cells.filter(cell => cell.week >= offset)
    .map(cell => ({ ...cell, week: cell.week - offset }));
  const firstWeekStart = new Date(grid.firstWeekStart.getTime() + offset * 7 * MS_PER_DAY);
  return { ...grid, cells, weekCount, firstWeekStart, monthLabels: calendarMonthLabels(cells, monthLabelText, locale) };
}

function calendarMonthLabels(
  cells: readonly CalendarCell[],
  monthLabelText: ((jsMonth: number, year: number) => string | undefined) | undefined,
  locale: string | undefined,
): { week: number; label: string }[] {
  // Label every distinct (year, month) present in the data, not just months
  // that happen to contain a Sunday-anchored cell — a sparse calendar (few
  // days per month, none landing on a Sunday) would otherwise render zero
  // month labels for months that do have data.
  const monthLabels: { week: number; label: string }[] = [];
  const seenMonths = new Set<string>();
  for (const cell of cells.slice().sort((a, b) => a.week - b.week || a.weekday - b.weekday)) {
    // Admitted dates are strict yyyy-mm-dd, so the text before the day is the (year, month) key;
    // only the first cell of each month is parsed into a Date.
    const key = cell.date.slice(0, -3);
    if (seenMonths.has(key)) continue;
    seenMonths.add(key);
    const cellDate = parseIsoDate(cell.date);
    monthLabels.push({
      week: cell.week,
      label:
        callerLabel(() => monthLabelText?.(cellDate.getUTCMonth(), cellDate.getUTCFullYear())) ??
        getDateTimeFormat(locale, { month: 'short', calendar: 'gregory', timeZone: 'UTC' }).format(cellDate),
    });
  }
  return monthLabels;
}

/** A caller label override: only a returned string replaces the built-in label. A throwing
 *  callback or any other result falls back, so one bad label never aborts a whole render. */
export function callerLabel(read: () => unknown): string | undefined {
  try {
    const label = read();
    return typeof label === 'string' ? label : undefined;
  } catch {
    return undefined;
  }
}

/** Splits `value`'s rank within `sorted` (ascending, pre-sorted by the caller) into `bucketCount` quartile-style buckets. */
export function quartileBucket(value: number, sorted: number[], bucketCount: number): number {
  if (sorted.length === 0) return 0;
  // `sorted` is ascending, so the count of elements <= value is found via an
  // upper-bound binary search (O(log n)) instead of scanning the whole array.
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! <= value) lo = mid + 1;
    else hi = mid;
  }
  const rank = lo / sorted.length;
  return Math.min(bucketCount - 1, Math.floor(rank * bucketCount));
}

/** The `count + 1` cell origins of one calendar axis. `callback` may place an origin; a value that is not
 *  finite, is negative or overlaps the previous cell falls back to even spacing, as does a throw. */
export function axisOrigins(
  count: number,
  start: number,
  cellSize: number,
  gap: number,
  callback: ((index: number) => number) | undefined,
): number[] {
  const positions: number[] = [];
  for (let index = 0; index <= count; index++) {
    const minimum = index === 0 ? 0 : positions[index - 1]! + cellSize;
    let origin = index === 0 ? start : minimum + gap;
    try {
      const supplied = callback?.(index);
      if (Number.isFinite(supplied) && supplied! >= 0 && (index === 0 || supplied! >= minimum)) origin = supplied!;
    } catch {
      // A throwing callback keeps the even spacing.
    }
    positions.push(origin);
  }
  return positions;
}
