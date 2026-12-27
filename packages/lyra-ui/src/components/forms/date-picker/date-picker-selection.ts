import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import type { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { LyraTimeInput } from '../input/time-input.class.js';
import { formatISO, isSameDay, localDate, parseISO, type CalendarMode } from './calendar-core.js';
import type { DatePickerAvailability } from './date-picker-availability.js';
import type { ViewPeriod } from './date-picker-navigation.js';
import { normalizeRangeTime } from './date-range-presets.js';
import {
  selectionWeekEnd,
  selectionWeekStart,
  type LyraDatePickerGranularity,
} from './date-selection-period.js';

export interface DateSelectionRange {
  from: Date | null;
  to: Date | null;
}

export type DateRangeTimes = { startTime: string; endTime: string };

interface DatePickerChangeRequestPayload {
  readonly startTime?: string;
  readonly endTime?: string;
  readonly value: string;
  readonly previousValue: string;
}

type DatePickerValuePayload = Omit<
  DatePickerChangeRequestPayload,
  'value' | 'previousValue'
> & {
  value: string;
  previousValue?: string;
};

export interface DatePickerSelectionHost {
  readonly hostElement: HTMLElement;
  readonly availability: DatePickerAvailability;
  readonly selectGuard: VetoWriteGuard;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly min: string;
  readonly max: string;
  readonly effectiveMode: CalendarMode;
  readonly effectiveGranularity: LyraDatePickerGranularity;
  readonly timeEnabled: boolean;
  readonly fdow: number;
  readonly selection: DateSelectionRange;
  readonly rangeTimes: DateRangeTimes;
  value: string;
  startTime: string;
  endTime: string;
  readonly resolvedToday: () => Date;
  readonly setCommittedValue: (value: string) => void;
  readonly setAppliedPreset: (preset: undefined) => void;
  readonly setFocusedDate: (date: Date | null) => void;
  readonly setFocusedViewStart: (date: Date) => void;
  readonly emitChangeRequest: (
    detail: DatePickerChangeRequestPayload,
  ) => CustomEvent<DatePickerChangeRequestPayload>;
  readonly emitInput: (detail: DatePickerValuePayload) => void;
  readonly emitChange: (detail: DatePickerValuePayload) => void;
}

export function serializeDateSelection(
  granularity: LyraDatePickerGranularity,
  mode: CalendarMode,
  from: Date | null,
  to: Date | null,
  openBounds = false,
): string {
  if (granularity === 'day' && mode === 'range' && openBounds) {
    // Open bounds always leave at least one side empty.
    if (from) return `${formatISO(from)}/`;
    return to ? `/${formatISO(to)}` : '';
  }
  if (!from) return '';
  if (granularity === 'year') return formatISO(from).slice(0, 4);
  if (granularity === 'month') return formatISO(from).slice(0, 7);
  if (granularity === 'week') return to ? `${formatISO(from)}/${formatISO(to)}` : formatISO(from);
  return mode === 'range' && to ? `${formatISO(from)}/${formatISO(to)}` : formatISO(from);
}

export function admitsRangeTimes(
  timeEnabled: boolean,
  from: Date | null,
  to: Date | null,
  times: DateRangeTimes,
): boolean {
  return (
    !timeEnabled ||
    !from ||
    !to ||
    !isSameDay(from, to) ||
    !times.startTime ||
    !times.endTime ||
    times.startTime <= times.endTime
  );
}

/** The whole weeks a week-granularity selection covers. A single week keeps its own seven days when
 *  the first day of the week changes later; rounding both ends would show two weeks. */
export function computeWeekSpan(selection: DateSelectionRange, mode: CalendarMode, fdow: number): DateSelectionRange {
  const { from, to } = selection;
  if (mode === 'single' && from) {
    const end = to && selectionWeekEnd(from, from.getDay());
    return end && isSameDay(end, to!) ? selection
      : { from: selectionWeekStart(from, fdow), to: selectionWeekEnd(from, fdow) };
  }
  return from
    ? { from: selectionWeekStart(from, fdow), to: selectionWeekEnd(to ?? from, fdow) }
    : { from: null, to: null };
}

/** The weeks a hover would select: the hovered row, or the pending start week through it. */
export function computeWeekPreviewSpan(
  rangePreview: Date | null,
  selection: DateSelectionRange,
  mode: CalendarMode,
  fdow: number,
): ViewPeriod | null {
  if (!rangePreview) return null;
  let start = selectionWeekStart(rangePreview, fdow);
  let end = selectionWeekEnd(rangePreview, fdow);
  const { from, to } = selection;
  if (mode === 'range' && from && !to) {
    const pendingStart = selectionWeekStart(from, fdow);
    const pendingEnd = selectionWeekEnd(from, fdow);
    if (pendingStart < start) start = pendingStart;
    if (pendingEnd > end) end = pendingEnd;
  }
  return { start, end };
}

export function commitDatePickerSelection(
  host: DatePickerSelectionHost,
  from: Date | null,
  to: Date | null,
  fire: boolean,
  times?: DateRangeTimes,
  openBounds = false,
): void {
  const next = serializeDateSelection(
    host.effectiveGranularity,
    host.effectiveMode,
    from,
    to,
    openBounds,
  );
  // Only flag a changed value because willUpdate consumes the flag on a value change.
  if (host.timeEnabled && times) {
    host.startTime = times.startTime;
    host.endTime = times.endTime;
  }
  const detail: DatePickerValuePayload = {
    value: next,
    previousValue: host.value,
    ...(host.timeEnabled ? host.rangeTimes : undefined),
  };
  if (next !== host.value) host.setCommittedValue(next);
  host.value = next;
  dispatchNativeInputEvent(host.hostElement);
  host.emitInput({ ...detail });
  if (fire) {
    emitValueEvents(host.hostElement, 'change', detail, (value) => host.emitChange(value));
  }
}

/** Routes a user pick through the cancelable request; `before` runs only when it commits. */
export function requestDatePickerCommit(
  host: DatePickerSelectionHost,
  from: Date | null,
  to: Date | null,
  fire: boolean,
  before: () => void,
  pickedDay: Date | null = from,
  times?: DateRangeTimes,
  openBounds = false,
): void {
  const mode = host.effectiveMode;
  const granularity = host.effectiveGranularity;
  const timeEnabled = host.timeEnabled;
  const timeDetail = timeEnabled ? (times ?? host.rangeTimes) : undefined;
  if (timeDetail && !admitsRangeTimes(timeEnabled, from, to, timeDetail)) return;
  requestThenCommit({
    requestDetail: {
      value: serializeDateSelection(granularity, mode, from, to, openBounds),
      previousValue: host.value,
      ...timeDetail,
    },
    emitRequest: (request) => host.emitChangeRequest(request),
    guard: host.selectGuard,
    commit: () => {
      if (
        host.disabled ||
        host.readonly ||
        mode !== host.effectiveMode ||
        granularity !== host.effectiveGranularity ||
        timeEnabled !== host.timeEnabled
      ) {
        return;
      }
      const min = parseISO(host.min);
      const max = parseISO(host.max);
      const today = host.resolvedToday();
      const { availability } = host;
      if (openBounds) {
        if (min && max && min > max) return;
        if (from) {
          if (availability.isDisabled(from, min, max, today, false)) return;
        } else if (to) {
          if (availability.isDisabled(to, min, max, today, false)) return;
        }
      } else if (granularity === 'month' || granularity === 'year') {
        if (!from) return;
        const months = granularity === 'month' ? 1 : 12;
        const end = localDate(from.getFullYear(), from.getMonth() + months, 0);
        availability.invalidatePeriod(from, end);
        if (availability.viewPeriodDisabled(from, end)) return;
      } else if (granularity === 'day' && from && to) {
        if (!availability.admitsRange(from, to, min, max, today)) return;
      } else if (!pickedDay || availability.isDisabled(pickedDay, min, max, today)) {
        return;
      }
      if (timeDetail && !admitsRangeTimes(host.timeEnabled, from, to, times ?? host.rangeTimes)) {
        return;
      }
      before();
      commitDatePickerSelection(host, from, to, fire, times, openBounds);
    },
  });
}

/** Commits the week containing an enabled day; in range mode, a first pick proposes the start
 * week's first day and a second pick spans both weeks. */
function selectDatePickerWeek(host: DatePickerSelectionHost, date: Date): void {
  const forgetPreset = (): void => { host.setAppliedPreset(undefined); };
  host.setFocusedDate(date);
  const start = selectionWeekStart(date, host.fdow);
  const end = selectionWeekEnd(date, host.fdow);
  if (host.effectiveMode !== 'range') {
    requestDatePickerCommit(host, start, end, true, forgetPreset, date);
    return;
  }
  const { from, to } = host.selection;
  if (!from || to) {
    requestDatePickerCommit(host, start, null, false, forgetPreset, date);
    return;
  }
  const pendingStart = selectionWeekStart(from, host.fdow);
  const pendingEnd = selectionWeekEnd(from, host.fdow);
  requestDatePickerCommit(
    host,
    pendingStart < start ? pendingStart : start,
    pendingEnd > end ? pendingEnd : end,
    true,
    forgetPreset,
    date,
  );
}

export function selectDatePickerDay(host: DatePickerSelectionHost, date: Date): void {
  if (host.readonly) return;
  const min = parseISO(host.min);
  const max = parseISO(host.max);
  const today = host.resolvedToday();
  if (host.availability.isDisabled(date, min, max, today)) return;
  if (host.effectiveGranularity === 'week') {
    selectDatePickerWeek(host, date);
    return;
  }
  const pending = host.selection;
  const hasPendingStart = Boolean(pending.from && !pending.to && !host.value.endsWith('/'));
  if (
    host.effectiveMode === 'range' &&
    hasPendingStart &&
    !host.availability.admitsRange(pending.from!, date, min, max, today)
  ) {
    return;
  }
  // A manually selected range has no appliedPreset even if its dates match one.
  const forgetPreset = (): void => { host.setAppliedPreset(undefined); };
  host.setFocusedDate(date);
  if (host.effectiveMode === 'range') {
    if (!hasPendingStart) {
      requestDatePickerCommit(host, date, null, false, forgetPreset);
    } else {
      let a = pending.from!;
      let b = date;
      if (b < a) [a, b] = [b, a];
      const times = host.rangeTimes;
      requestDatePickerCommit(
        host,
        a,
        b,
        true,
        forgetPreset,
        date,
        admitsRangeTimes(host.timeEnabled, a, b, times)
          ? undefined
          : { startTime: times.startTime, endTime: '' },
      );
    }
  } else {
    requestDatePickerCommit(host, date, null, true, forgetPreset);
  }
}

/** A week-number click picks its row through the row's first enabled day. */
export function selectDatePickerWeekRow(host: DatePickerSelectionHost, week: readonly Date[]): void {
  if (host.effectiveGranularity !== 'week' || host.readonly) return;
  const min = parseISO(host.min);
  const max = parseISO(host.max);
  const today = host.resolvedToday();
  const day = week.find((date) => !host.availability.isDisabled(date, min, max, today));
  if (day) selectDatePickerDay(host, day);
}

/** Commits a month or year from its selection view. */
export function selectDatePickerPeriod(host: DatePickerSelectionHost, start: Date): void {
  if (host.readonly) return;
  host.setFocusedViewStart(start);
  requestDatePickerCommit(host, start, null, true, () => { host.setAppliedPreset(undefined); });
}

export function editDatePickerTime(
  host: DatePickerSelectionHost,
  event: CustomEvent<{ value: string }>,
  field: keyof DateRangeTimes,
): void {
  event.stopPropagation();
  const input = event.currentTarget as LyraTimeInput;
  const { from, to } = host.selection;
  const times = host.rangeTimes;
  if (from && host.timeEnabled && !host.disabled && !host.readonly) {
    const proposed = { ...times, [field]: normalizeRangeTime(event.detail.value) };
    if (proposed[field] !== times[field]) {
      requestDatePickerCommit(
        host,
        from,
        to,
        to !== null,
        () => { host.setAppliedPreset(undefined); },
        from,
        proposed,
      );
    }
  }
  input.value = host.rangeTimes[field];
}
