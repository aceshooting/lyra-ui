import type { ComplexAttributeConverter } from 'lit';
import { literalSetConverter } from '../../../internal/converters.js';
import { clampDate, localDate } from './calendar-core.js';

/** Internal hook allowing `<lr-date-input>` to sync dynamic day slots synchronously before awaiting updateComplete.
 * It lives here so that the field does not load the calendar's templates. */
export const SYNC_DAY_SLOTS = Symbol('lyra.datePicker.syncDaySlots');

/** First weekday column vocabulary shared by `<lr-date-picker>` and `<lr-date-input>`. */
export type LyraDateFirstDayOfWeek =
  | 'auto'
  | 'sun'
  | 'mon'
  | 'tue'
  | 'wed'
  | 'thu'
  | 'fri'
  | 'sat';

export const firstDayOfWeekConverter = literalSetConverter<LyraDateFirstDayOfWeek>(
  ['auto', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  'auto',
);

/** What one pick selects: a day, the week containing a day, a month, or a year. */
export type LyraDatePickerGranularity = 'day' | 'week' | 'month' | 'year';

export function normalizeGranularity(value: unknown): LyraDatePickerGranularity {
  return value === 'week' || value === 'month' || value === 'year' ? value : 'day';
}

export const granularityConverter: ComplexAttributeConverter<LyraDatePickerGranularity> = {
  fromAttribute: normalizeGranularity,
  toAttribute: normalizeGranularity,
};

/** Reads an ISO `YYYY` or `YYYY-MM` period as its first day. */
export function parseCoarsePeriod(text: string): Date | null {
  const match = /^(\d{4})(?:-(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const month = match[2] === undefined ? 1 : Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) return null;
  return localDate(Number.parseInt(match[1]!, 10), month - 1, 1);
}

export function selectionWeekStart(date: Date, firstDay: number): Date {
  const offset = (date.getDay() - firstDay + 7) % 7;
  return clampDate(localDate(date.getFullYear(), date.getMonth(), date.getDate() - offset), localDate(0), null);
}

/** Last day of the week containing `date`, measured from `date` itself so a week clamped at
 * 0000-01-01 never spills into the following week. */
export function selectionWeekEnd(date: Date, firstDay: number): Date {
  const offset = (date.getDay() - firstDay + 7) % 7;
  return clampDate(localDate(date.getFullYear(), date.getMonth(), date.getDate() + 6 - offset), null, localDate(9999, 11, 31));
}
