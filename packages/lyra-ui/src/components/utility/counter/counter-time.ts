/** Calendar-aware time splitting for `<lr-counter>`. Pure functions; no DOM. */

export type LyraCounterUnit = 'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds';

/** Every unit, largest to smallest. */
export const COUNTER_UNITS: readonly LyraCounterUnit[] = ['years', 'months', 'days', 'hours', 'minutes', 'seconds'];

/** Fixed-length units in milliseconds; months and years vary and have no entry. */
export const COUNTER_UNIT_MS: Readonly<Partial<Record<LyraCounterUnit, number>>> = {
  days: 86_400_000,
  hours: 3_600_000,
  minutes: 60_000,
  seconds: 1000,
};

export type LyraCounterValues = Partial<Record<LyraCounterUnit, number>>;

const MONTH_DAYS: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysInMonth(year: number, month: number): number {
  if (month === 1 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) return 29;
  return MONTH_DAYS[month]!;
}

/** @internal Adds calendar months in local time, clamping to the last day of a shorter month. */
export function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  if (Number.isNaN(result.getTime()) || !Number.isFinite(months)) {
    result.setTime(Number.NaN);
    return result;
  }
  const totalMonths = date.getFullYear() * 12 + date.getMonth() + Math.trunc(months);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths - targetYear * 12;
  const maxDay = daysInMonth(targetYear, targetMonth);
  // One setter call keeps years 0-99 out of the 1900s mapping and avoids intermediate
  // day-1 / day-0 steps that overflow the +/-8.64e15 ms Date boundary months.
  result.setFullYear(targetYear, targetMonth, Math.min(date.getDate(), maxDay));
  return result;
}

/**
 * Splits the span between two instants into `largest`..`smallest` units. Time above `largest` rolls
 * into it; time below `smallest` is dropped. Years and months follow the local calendar and step from
 * the fixed end (`from` when counting up, `to` when `countdown`); days and smaller are exact elapsed
 * time, so a day is always 24 real hours. A negative span counts as zero.
 */
export function splitDuration(
  from: Date,
  to: Date,
  largest: LyraCounterUnit,
  smallest: LyraCounterUnit,
  countdown = false,
): LyraCounterValues {
  const shown = COUNTER_UNITS.slice(COUNTER_UNITS.indexOf(largest), COUNTER_UNITS.indexOf(smallest) + 1);
  const result: LyraCounterValues = {};
  const end = to.getTime() < from.getTime() ? from : to;
  let rest = end.getTime() - from.getTime();

  if (largest === 'years' || largest === 'months') {
    let months = (end.getFullYear() - from.getFullYear()) * 12 + end.getMonth() - from.getMonth();
    const restAfter = (count: number): number =>
      countdown
        ? addCalendarMonths(end, -count).getTime() - from.getTime()
        : end.getTime() - addCalendarMonths(from, count).getTime();
    let restAfterMonths = restAfter(months);
    if (!(restAfterMonths >= 0)) {
      months--;
      restAfterMonths = restAfter(months);
    }
    rest = restAfterMonths;
    // A countdown rounds up to its smallest unit so zero only arrives with the end date.
    if (countdown && (smallest === 'months' || smallest === 'years')) {
      if (rest > 0) months++;
      if (smallest === 'years') months = Math.ceil(months / 12) * 12;
    }
    if (largest === 'years') {
      result.years = Math.floor(months / 12);
      months %= 12;
    }
    if (shown.includes('months')) result.months = months;
  }

  for (const unit of ['days', 'hours', 'minutes', 'seconds'] as const) {
    if (!shown.includes(unit)) continue;
    const length = COUNTER_UNIT_MS[unit]!;
    result[unit] = Math.floor(rest / length);
    rest %= length;
  }
  return result;
}

/**
 * Time until the next display change, using the same fixed-end calendar arithmetic as splitting.
 * `Infinity` when the next month or year boundary lies outside the Date range, so none follows.
 */
export function counterTickDelay(
  target: number,
  now: number,
  smallest: LyraCounterUnit,
  values: LyraCounterValues,
  countdown: boolean,
): number {
  const step = COUNTER_UNIT_MS[smallest];
  const months = (values.years ?? 0) * 12 + (values.months ?? 0);
  if (step === undefined) {
    const increment = smallest === 'years' ? 12 : 1;
    const boundary = countdown ? increment - months : months + increment;
    const next = addCalendarMonths(new Date(target), boundary).getTime();
    return Number.isFinite(next) ? next - now : Number.POSITIVE_INFINITY;
  }
  if (countdown) return (target - now) % step || step;
  const calendar = values.years !== undefined || values.months !== undefined;
  const date = new Date(target);
  const anchor = calendar ? addCalendarMonths(date, months).getTime() : target;
  const elapsed = Math.max(0, now - anchor);
  const next = anchor + (Math.floor(elapsed / step) + 1) * step;
  const monthEnd = calendar ? addCalendarMonths(date, months + 1).getTime() : Number.NaN;
  return (Number.isFinite(monthEnd) ? Math.min(next, monthEnd) : next) - now;
}
