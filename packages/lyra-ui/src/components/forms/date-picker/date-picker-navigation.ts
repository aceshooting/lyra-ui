import {
  addMonths,
  addMonthsClampingDay,
  clampDate,
  isSameDay,
  localDate,
} from './calendar-core.js';
import { inclusiveDayCount } from './date-picker-disabled-dates.js';

export type DatePickerView = 'days' | 'months' | 'years' | 'decades';

export interface ViewPeriod {
  start: Date;
  end: Date;
}

// Limit cumulative probes to a century of days even when the predicate rejects every day.
const MAX_PERIOD_SEARCH_DAYS = 366 * 100;

export function viewPeriodMonths(view: DatePickerView): number {
  if (view === 'years') return 12;
  if (view === 'decades') return 120;
  return 1;
}

export function viewPeriodStart(date: Date, view: DatePickerView): Date {
  if (view === 'years') return localDate(date.getFullYear(), 0, 1);
  if (view === 'decades') {
    return localDate(Math.floor(date.getFullYear() / 10) * 10, 0, 1);
  }
  return localDate(date.getFullYear(), date.getMonth(), 1);
}

function viewPageStart(viewDate: Date, view: DatePickerView): Date {
  const year = viewDate.getFullYear();
  if (view === 'months') return localDate(year, 0, 1);
  if (view === 'years') return localDate(Math.floor(year / 12) * 12, 0, 1);
  return localDate(Math.floor(year / 120) * 120, 0, 1);
}

export function computeViewPeriods(viewDate: Date, view: DatePickerView): ViewPeriod[] {
  const pageStart = viewPageStart(viewDate, view);
  const span = viewPeriodMonths(view);
  return Array.from({ length: 12 }, (_, index) => {
    const start = addMonths(pageStart, index * span);
    return {
      start,
      end: clampDate(
        localDate(start.getFullYear(), start.getMonth() + span, 0),
        null,
        localDate(9999, 11, 31),
      ),
    };
  }).filter((period) => period.start.getFullYear() <= 9999);
}

export function nextViewInChain(view: DatePickerView): DatePickerView {
  switch (view) {
    case 'days': return 'months';
    case 'months': return 'years';
    case 'years': return 'decades';
    case 'decades': return 'decades';
  }
}

export function viewStepMonths(view: DatePickerView): number {
  if (view === 'months') return 12;
  if (view === 'years') return 144;
  return 1440;
}

export function clampViewAnchorDate(date: Date, visibleMonths: 1 | 2): Date {
  return clampDate(date, localDate(0), localDate(9999, 12 - visibleMonths, 1));
}

export function slideViewDateForFocus(
  viewDate: Date,
  next: Date,
  visibleMonths: 1 | 2,
): Date {
  const firstMonth = clampViewAnchorDate(
    localDate(viewDate.getFullYear(), viewDate.getMonth(), 1),
    visibleMonths,
  );
  const nextMonth = localDate(next.getFullYear(), next.getMonth(), 1);
  const lastMonth = addMonths(firstMonth, visibleMonths - 1);
  if (nextMonth < firstMonth) return nextMonth;
  if (nextMonth > lastMonth) return addMonths(nextMonth, -(visibleMonths - 1));
  return firstMonth;
}

export function findFirstEnabledViewPeriod(options: {
  start: Date;
  direction: -1 | 1;
  view: DatePickerView;
  allDatesDisabled: boolean;
  isPeriodDisabled: (start: Date, end: Date) => boolean;
}): Date | null {
  if (options.allDatesDisabled) return null;
  const span = viewPeriodMonths(options.view);
  let candidate = viewPeriodStart(options.start, options.view);
  let probedDays = 0;
  for (let index = 0; index < 366 && probedDays < MAX_PERIOD_SEARCH_DAYS; index++) {
    if (candidate.getFullYear() < 0 || candidate.getFullYear() > 9999) return null;
    const end = localDate(candidate.getFullYear(), candidate.getMonth() + span, 0);
    if (!options.isPeriodDisabled(candidate, end)) return candidate;
    probedDays += inclusiveDayCount(candidate, end);
    candidate = addMonths(candidate, options.direction * span);
  }
  return null;
}

export function resolveActiveViewFocus(options: {
  periods: readonly ViewPeriod[];
  view: DatePickerView;
  focusedViewStart: Date | null;
  selectionFrom: Date | null;
  viewDate: Date;
  isPeriodDisabled: (start: Date, end: Date) => boolean;
}): Date | null {
  const inView = (candidate: Date | null): Date | null => {
    if (!candidate) return null;
    const start = viewPeriodStart(candidate, options.view);
    const period = options.periods.find((item) => isSameDay(item.start, start));
    return period && !options.isPeriodDisabled(period.start, period.end)
      ? period.start
      : null;
  };
  const fallback = options.periods.find(
    (period) => !options.isPeriodDisabled(period.start, period.end),
  );
  return (
    inView(options.focusedViewStart) ??
    inView(options.selectionFrom) ??
    inView(options.viewDate) ??
    fallback?.start ??
    null
  );
}

export type DayGridKeyResult =
  | { readonly kind: 'ignore' }
  | { readonly kind: 'activate'; readonly date: Date }
  | { readonly kind: 'move'; readonly date: Date | null };

export function resolveDayGridKey(options: {
  key: string;
  rtl: boolean;
  current: Date;
  allDatesDisabled: boolean;
  isDayDisabled: (date: Date) => boolean;
}): DayGridKeyResult {
  const step = (base: Date, days: number): Date =>
    localDate(base.getFullYear(), base.getMonth(), base.getDate() + days);
  const firstEnabledFrom = (base: Date, dayStep: number): Date | null => {
    if (options.allDatesDisabled) return null;
    let d = base;
    for (let i = 0; i < 366; i++) {
      if (d.getFullYear() < 0 || d.getFullYear() > 9999) return null;
      if (!options.isDayDisabled(d)) return d;
      d = step(d, dayStep);
    }
    return null;
  };

  const forwardKey = options.rtl ? 'ArrowLeft' : 'ArrowRight';
  const backwardKey = options.rtl ? 'ArrowRight' : 'ArrowLeft';
  switch (options.key) {
    case backwardKey:
      return { kind: 'move', date: firstEnabledFrom(step(options.current, -1), -1) };
    case forwardKey:
      return { kind: 'move', date: firstEnabledFrom(step(options.current, 1), 1) };
    case 'ArrowUp':
      return { kind: 'move', date: firstEnabledFrom(step(options.current, -7), -1) };
    case 'ArrowDown':
      return { kind: 'move', date: firstEnabledFrom(step(options.current, 7), 1) };
    case 'PageUp': {
      const target = addMonthsClampingDay(options.current, -1);
      let next = firstEnabledFrom(target, -1);
      if (!next) {
        const forward = firstEnabledFrom(target, 1);
        next = forward && forward < options.current ? forward : null;
      }
      return { kind: 'move', date: next };
    }
    case 'PageDown':
      return { kind: 'move', date: firstEnabledFrom(addMonthsClampingDay(options.current, 1), 1) };
    case 'Home':
      return {
        kind: 'move',
        date: firstEnabledFrom(
          localDate(options.current.getFullYear(), options.current.getMonth(), 1),
          1,
        ),
      };
    case 'End':
      return {
        kind: 'move',
        date: firstEnabledFrom(
          localDate(options.current.getFullYear(), options.current.getMonth() + 1, 0),
          -1,
        ),
      };
    case 'Enter':
    case ' ':
      return { kind: 'activate', date: options.current };
    default:
      return { kind: 'ignore' };
  }
}

export type ViewGridKeyResult =
  | { readonly kind: 'ignore' }
  | { readonly kind: 'activate'; readonly date: Date }
  | { readonly kind: 'move'; readonly date: Date | null };

export function resolveViewGridKey(options: {
  key: string;
  rtl: boolean;
  view: DatePickerView;
  current: Date;
  periods: readonly ViewPeriod[];
  allDatesDisabled: boolean;
  isPeriodDisabled: (start: Date, end: Date) => boolean;
}): ViewGridKeyResult {
  const span = viewPeriodMonths(options.view);
  const forwardKey = options.rtl ? 'ArrowLeft' : 'ArrowRight';
  const backwardKey = options.rtl ? 'ArrowRight' : 'ArrowLeft';
  const firstEnabled = (start: Date, direction: -1 | 1): Date | null =>
    findFirstEnabledViewPeriod({
      start,
      direction,
      view: options.view,
      allDatesDisabled: options.allDatesDisabled,
      isPeriodDisabled: options.isPeriodDisabled,
    });

  switch (options.key) {
    case backwardKey:
      return { kind: 'move', date: firstEnabled(addMonths(options.current, -span), -1) };
    case forwardKey:
      return { kind: 'move', date: firstEnabled(addMonths(options.current, span), 1) };
    case 'ArrowUp':
      return { kind: 'move', date: firstEnabled(addMonths(options.current, -4 * span), -1) };
    case 'ArrowDown':
      return { kind: 'move', date: firstEnabled(addMonths(options.current, 4 * span), 1) };
    case 'Home':
      return {
        kind: 'move',
        date: options.periods.find(
          (period) => !options.isPeriodDisabled(period.start, period.end),
        )?.start ?? null,
      };
    case 'End':
      return {
        kind: 'move',
        date: [...options.periods]
          .reverse()
          .find((period) => !options.isPeriodDisabled(period.start, period.end))
          ?.start ?? null,
      };
    case 'Enter':
    case ' ':
      return { kind: 'activate', date: options.current };
    default:
      return { kind: 'ignore' };
  }
}
