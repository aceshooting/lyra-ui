import type { PropertyValues } from 'lit';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { finiteCount } from '../../../internal/numbers.js';
import {
  addMonths,
  clampDate,
  formatISO,
  isSameDay,
  localDate,
  parseISO,
  type CalendarMode,
} from './calendar-core.js';
import {
  inclusiveDayCount,
  parseDisabledWeekdays,
  projectDisabledDateKeys,
} from './date-picker-disabled-dates.js';
import {
  computeViewPeriods,
  findFirstEnabledViewPeriod,
  slideViewDateForFocus,
  viewPeriodMonths,
  viewPeriodStart,
  type DatePickerView,
} from './date-picker-navigation.js';
import type { LyraDatePickerGranularity } from './date-selection-period.js';

// A decade is the widest selectable period; ten 366-day years safely bounds the scan.
const MAX_VIEW_PERIOD_DAYS = 366 * 10;

// Hover previews, roving focus and the shown month leave period availability unchanged.
const AVAILABILITY_NEUTRAL_KEYS: ReadonlySet<PropertyKey> = new Set([
  'rangePreview',
  'focusedDate',
  'viewDate',
]);

export interface DatePickerAvailabilityHost {
  readonly disabled: boolean;
  readonly min: string;
  readonly max: string;
  readonly disablePast: boolean;
  readonly disableFuture: boolean;
  readonly disabledDates: string | string[] | Date[];
  readonly disabledDaysOfWeek: string;
  readonly isDateDisabled?: (date: Date) => boolean;
  readonly minRange: number;
  readonly maxRange: number;
  readonly effectiveMode: CalendarMode;
  readonly effectiveGranularity: LyraDatePickerGranularity;
  readonly effectiveView: DatePickerView;
  readonly visibleMonths: 1 | 2;
  readonly value: string;
  readonly selection: { readonly from: Date | null; readonly to: Date | null };
  readonly focusedDateValue: Date | null;
  readonly viewDate: Date;
  readonly resolvedToday: () => Date;
  readonly setFocusedDate: (date: Date | null) => void;
  readonly setViewDate: (date: Date) => void;
  readonly setFocusPending: (pending: boolean) => void;
  readonly setConstraintFocusOwner: (owner: Element | undefined) => void;
  readonly hostElement: HTMLElement;
  readonly checkDisabled?: (
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange?: boolean,
  ) => boolean;
}

/** The picked start of a range that still waits for its end. `YYYY-MM-DD/` is a finished range without an end. */
export function pendingRangeStart(
  host: Pick<DatePickerAvailabilityHost, 'effectiveMode' | 'selection' | 'value'>,
): Date | null {
  const { from, to } = host.selection;
  return host.effectiveMode === 'range' && !to && !host.value.endsWith('/') ? from : null;
}

/**
 * Caches parsed disabled date sets, disabled weekday sets, and per-update view-period availability
 * for a `<lr-date-picker>` instance, and evaluates day, range, and period availability.
 */
export class DatePickerAvailability {
  private disabledDatesSource?: string | string[] | Date[];
  private disabledDatesSet = new Set<string>();
  private disabledWeekdaysSource?: string;
  private disabledWeekdaysSet = new Set<number>();
  private readonly viewPeriodCache = new Map<string, boolean>();
  /** Changes with every answer that `viewPeriodDisabled` may give differently. */
  periodRevision = 0;

  constructor(private readonly host: DatePickerAvailabilityHost) {}

  get disabledDateKeys(): ReadonlySet<string> {
    if (this.disabledDatesSource === this.host.disabledDates) return this.disabledDatesSet;
    this.disabledDatesSource = this.host.disabledDates;
    this.disabledDatesSet = new Set(projectDisabledDateKeys(this.host.disabledDates));
    return this.disabledDatesSet;
  }

  get disabledWeekdays(): ReadonlySet<number> {
    if (this.disabledWeekdaysSource === this.host.disabledDaysOfWeek) return this.disabledWeekdaysSet;
    this.disabledWeekdaysSource = this.host.disabledDaysOfWeek;
    this.disabledWeekdaysSet = parseDisabledWeekdays(this.host.disabledDaysOfWeek);
    return this.disabledWeekdaysSet;
  }

  /** O(1) answer for a calendar where no day can ever be selected. */
  get allDatesDisabled(): boolean {
    return this.host.disabled || this.disabledWeekdays.size >= 7;
  }

  clearPeriodCache(): void {
    this.periodRevision++;
    this.viewPeriodCache.clear();
  }

  invalidatePeriod(start: Date, end: Date): void {
    this.periodRevision++;
    this.viewPeriodCache.delete(`${formatISO(start)}/${formatISO(end)}`);
  }

  invalidatePeriodCacheIfNeeded(changed: PropertyValues): void {
    // The value only changes availability through a pending day range (minRange/maxRange), or through
    // a predicate that reads it.
    const valueNeutral =
      this.host.effectiveMode !== 'range' ||
      this.host.effectiveGranularity !== 'day' ||
      (!this.host.isDateDisabled &&
        finiteCount(this.host.minRange, 0) === 0 && finiteCount(this.host.maxRange, 0) === 0);
    if (
      changed.size === 0 ||
      [...changed.keys()].some(
        (key) => !AVAILABILITY_NEUTRAL_KEYS.has(key) && !(key === 'value' && valueNeutral),
      )
    ) {
      this.clearPeriodCache();
    }
  }

  isDisabled(
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange = true,
  ): boolean {
    if (this.host.checkDisabled) {
      return this.host.checkDisabled(d, min, max, today, pendingRange);
    }
    return this.evaluateDisabled(d, min, max, today, pendingRange);
  }

  evaluateDisabled(
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange = true,
  ): boolean {
    if (!Number.isFinite(d.getTime()) || d.getFullYear() < 0 || d.getFullYear() > 9999) return true;
    // readonly days stay reachable; selection ignores them.
    if (this.host.disabled) return true;
    if (min && d < min) return true;
    if (max && d > max) return true;
    if (this.host.disablePast && d < today) return true;
    if (this.host.disableFuture && d > today) return true;
    if (this.disabledDateKeys.has(formatISO(d))) return true;
    if (this.disabledWeekdays.has(d.getDay())) return true;
    try {
      if (this.host.isDateDisabled?.(new Date(d.getTime()))) return true;
    } catch {
      // A consumer predicate is advisory. A thrown predicate must not make the calendar unusable.
    }
    if (pendingRange && this.host.effectiveGranularity === 'day') {
      const from = pendingRangeStart(this.host);
      if (from && !isSameDay(from, d)) {
        const length = inclusiveDayCount(from, d);
        const minimum = finiteCount(this.host.minRange, 0);
        const maximum = finiteCount(this.host.maxRange, 0);
        if (minimum > 0 && length < minimum) return true;
        if (maximum > 0 && length > maximum) return true;
      }
    }
    return false;
  }

  /**
   * Finds the closest enabled date around an invalid roving-focus anchor.
   * Constraints can move the first valid date outside the current month, so
   * the search deliberately isn't limited to the visible grid.
   */
  nearestEnabledDate(
    anchor: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
  ): Date | null {
    if (this.allDatesDisabled) return null;
    let lower = min ?? localDate(0);
    let upper = max ?? localDate(9999, 11, 31);
    if (this.host.disablePast && today > lower) lower = today;
    if (this.host.disableFuture && today < upper) upper = today;
    if (lower > upper) return null;
    anchor = clampDate(anchor, lower, upper);
    if (!this.isDisabled(anchor, min, max, today)) return new Date(anchor.getTime());
    for (let distance = 1; distance <= 732; distance++) {
      const before = localDate(
        anchor.getFullYear(),
        anchor.getMonth(),
        anchor.getDate() - distance,
      );
      if (!this.isDisabled(before, min, max, today)) return before;
      const after = localDate(
        anchor.getFullYear(),
        anchor.getMonth(),
        anchor.getDate() + distance,
      );
      if (!this.isDisabled(after, min, max, today)) return after;
    }
    return null;
  }

  isVisibleDate(date: Date): boolean {
    const viewDate = this.host.viewDate;
    const start = localDate(viewDate.getFullYear(), viewDate.getMonth(), 1);
    const end = addMonths(start, this.host.visibleMonths);
    return date >= start && date < end;
  }

  /**
   * Keeps the grid's single `tabindex="0"` cell usable when a selected or
   * previously focused date becomes disabled through a live constraint
   * update. An all-disabled calendar intentionally has no focusable day.
   */
  normalizeFocusedDate(min: Date | null, max: Date | null, today: Date): void {
    const anchor =
      this.host.focusedDateValue ??
      this.host.selection.from ??
      (this.host.effectiveView === 'days' ? this.host.viewDate : null);
    if (!anchor) return;

    const disabled = this.isDisabled(anchor, min, max, today);
    if (!disabled && this.isVisibleDate(anchor)) return;

    const next = disabled
      ? this.nearestEnabledDate(anchor, min, max, today)
      : this.firstEnabledDate(min, max, today);
    if (!next) {
      this.host.setFocusedDate(null);
      this.host.setFocusPending(false);
      return;
    }

    this.host.setFocusedDate(next);
    this.host.setViewDate(
      slideViewDateForFocus(this.host.viewDate, next, this.host.visibleMonths),
    );
    // Only repair DOM focus when constraints invalidate the focused cell. Navigation alone must
    // preserve focus outside the grid. Keyboard paths set focusPending explicitly.
    const active = shadowFocusTarget(this.host.hostElement);
    if (disabled && active?.matches('[part~="day"]')) {
      this.host.setConstraintFocusOwner(active);
      this.host.setFocusPending(true);
    }
  }

  /**
   * The first enabled day at/after the first visible month's start, scanning forward across all
   * visible months so the empty-grid case never defaults to a possibly-disabled day 1.
   */
  firstEnabledDate(min: Date | null, max: Date | null, today: Date): Date | null {
    if (this.allDatesDisabled) return null;
    const viewDate = this.host.viewDate;
    let d = localDate(viewDate.getFullYear(), viewDate.getMonth(), 1);
    const lastVisibleMonth = addMonths(d, this.host.visibleMonths - 1);
    const boundEnd = localDate(
      lastVisibleMonth.getFullYear(),
      lastVisibleMonth.getMonth() + 1,
      0,
    );
    for (let i = 0; i < 732 && d <= boundEnd; i++) {
      if (!this.isDisabled(d, min, max, today)) return d;
      d = localDate(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    return null;
  }

  /** Completed ranges admit endpoints and inclusive length independently of a pending start. */
  admitsRange(
    from: Date,
    to: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
  ): boolean {
    if (
      this.isDisabled(from, min, max, today, false) ||
      this.isDisabled(to, min, max, today, false)
    ) {
      return false;
    }
    const length = inclusiveDayCount(from, to);
    const minimum = finiteCount(this.host.minRange, 0);
    const maximum = finiteCount(this.host.maxRange, 0);
    return (minimum === 0 || length >= minimum) && (maximum === 0 || length <= maximum);
  }

  /** Returns whether a selection period contains at least one selectable day. */
  viewPeriodHasEnabledDate(start: Date, end: Date): boolean {
    if (this.allDatesDisabled) return false;
    const key = `${formatISO(start)}/${formatISO(end)}`;
    const cached = this.viewPeriodCache.get(key);
    if (cached !== undefined) return cached;

    const min = parseISO(this.host.min);
    const max = parseISO(this.host.max);
    const today = this.host.resolvedToday();
    let first = min && min > start ? min : start;
    let last = max && max < end ? max : end;
    // Past/future limits bound the scan too, so a long run of unavailable periods stays cheap.
    if (this.host.disablePast && today > first) first = today;
    if (this.host.disableFuture && today < last) last = today;
    // A pending range start admits only days within maxRange of it, so the scan stays in that window.
    const maximum = finiteCount(this.host.maxRange, 0);
    const from =
      maximum > 0 && this.host.effectiveGranularity === 'day' ? pendingRangeStart(this.host) : null;
    if (from) {
      const earliest = localDate(from.getFullYear(), from.getMonth(), from.getDate() - (maximum - 1));
      const latest = localDate(from.getFullYear(), from.getMonth(), from.getDate() + (maximum - 1));
      if (earliest > first) first = earliest;
      if (latest < last) last = latest;
    }
    if (first > last) {
      this.viewPeriodCache.set(key, false);
      return false;
    }

    let date = localDate(first.getFullYear(), first.getMonth(), first.getDate());
    const lastTime = localDate(last.getFullYear(), last.getMonth(), last.getDate()).getTime();
    for (let days = 0; days < MAX_VIEW_PERIOD_DAYS && date.getTime() <= lastTime; days++) {
      if (!this.isDisabled(date, min, max, today)) {
        this.viewPeriodCache.set(key, true);
        return true;
      }
      date = localDate(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    }

    this.viewPeriodCache.set(key, false);
    return false;
  }

  viewPeriodDisabled(start: Date, end: Date): boolean {
    return !this.viewPeriodHasEnabledDate(start, end);
  }

  /** Keeps an all-disabled selection page on a page with an enabled period. */
  clampViewDateToEnabledPeriod(view = this.host.effectiveView): Date | null {
    if (view === 'days' || this.allDatesDisabled) return null;
    const periods = computeViewPeriods(this.host.viewDate, view);
    if (periods.some((period) => !this.viewPeriodDisabled(period.start, period.end))) return null;

    const first = periods[0]!;
    const last = periods[periods.length - 1]!;
    const span = viewPeriodMonths(view);
    const min = parseISO(this.host.min);
    const max = parseISO(this.host.max);
    const forward = min && last.end < min;
    const backward = max && first.start > max;
    const search = (start: Date, direction: -1 | 1): Date | null =>
      findFirstEnabledViewPeriod({
        start,
        direction,
        view,
        allDatesDisabled: this.allDatesDisabled,
        isPeriodDisabled: (s, e) => this.viewPeriodDisabled(s, e),
      });
    const next = forward
      ? search(viewPeriodStart(min, view), 1)
      : backward
        ? search(viewPeriodStart(max, view), -1)
        : search(addMonths(last.start, span), 1) ?? search(addMonths(first.start, -span), -1);
    if (!next) return null;

    this.host.setViewDate(localDate(next.getFullYear(), next.getMonth(), 1));
    return next;
  }
}
