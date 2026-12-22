import type { IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { runFormValidators } from '../../../internal/form-validator-runtime.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { calendarAnchor } from '../../../internal/zoned-calendar-day.js';
import { formatISO, localDate, resolveFirstDayOfWeek } from './calendar-core.js';
import {
  extractDateInputDates,
  isIncompleteRangeValue,
} from './date-input-format.js';
import { inclusiveDayCount } from './date-picker-disabled-dates.js';
import {
  selectionWeekEnd,
  selectionWeekStart,
  type LyraDateFirstDayOfWeek,
  type LyraDatePickerGranularity,
} from './date-selection-period.js';

export interface DateInputValidityContext {
  readonly host: unknown;
  readonly value: string;
  readonly required: boolean;
  readonly typedBadInput: boolean;
  readonly min: string;
  readonly max: string;
  readonly today: string;
  readonly timeZone: string;
  readonly now: () => Date;
  readonly disablePast: boolean;
  readonly disableFuture: boolean;
  readonly granularity: LyraDatePickerGranularity;
  readonly rangeMode: boolean;
  readonly allowOpenRange: boolean;
  readonly firstDayOfWeek: LyraDateFirstDayOfWeek;
  readonly effectiveLocale: string;
  readonly minRange: number;
  readonly maxRange: number;
  readonly disabledDateKeys: ReadonlySet<string>;
  readonly disabledWeekdays: ReadonlySet<number>;
  readonly isDateDisabled?: (date: Date) => boolean;
  readonly validators: unknown;
  readonly parseStrictISO: (text: string) => Date | null;
  readonly displayDate: (date: Date) => string;
  readonly localize: (key: string, fallback?: undefined, values?: Record<string, string>) => string;
}

function formatDayDuration(count: number, locale: string): string {
  try {
    return getNumberFormat(locale, {
      style: 'unit',
      unit: 'day',
      unitDisplay: 'long',
    }).format(count);
  } catch {
    return getNumberFormat(locale).format(count);
  }
}

function resolveValidationDay(
  date: Date,
  min: Date | null,
  max: Date | null,
  today: Date,
  disabled: (day: Date) => boolean,
  ctx: Pick<DateInputValidityContext, 'granularity' | 'firstDayOfWeek' | 'effectiveLocale' | 'disablePast' | 'disableFuture'>,
): Date {
  if (ctx.granularity === 'day') return date;
  let start = date;
  let end: Date;
  if (ctx.granularity === 'week') {
    const firstDay = resolveFirstDayOfWeek(ctx.firstDayOfWeek, ctx.effectiveLocale);
    start = selectionWeekStart(date, firstDay);
    end = selectionWeekEnd(date, firstDay);
  } else {
    end = localDate(date.getFullYear(), ctx.granularity === 'year' ? 12 : date.getMonth() + 1, 0);
  }
  const lower = ctx.disablePast && (!min || min < today) ? today : min;
  const upper = ctx.disableFuture && (!max || max > today) ? today : max;
  if (lower && end < lower) return end;
  if (upper && start > upper) return start;
  if (lower && start < lower) start = lower;
  if (upper && end > upper) end = upper;
  for (
    let day = start;
    day <= end;
    day = localDate(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    if (!disabled(day)) return day;
  }
  return start;
}

export function evaluateDateInputValidity(
  ctx: DateInputValidityContext,
): { readonly flags: ValidityStateFlags; readonly message: IntrinsicValidityMessage } {
  const flags: ValidityStateFlags = {};
  let underflowMessage: IntrinsicValidityMessage = '';
  let overflowMessage: IntrinsicValidityMessage = '';
  const incompleteRange = isIncompleteRangeValue(ctx.value, ctx.rangeMode);
  if (ctx.required && (ctx.value === '' || incompleteRange)) flags.valueMissing = true;
  if (ctx.typedBadInput) flags.badInput = true;

  if (ctx.value !== '') {
    const dates = extractDateInputDates(ctx.value, {
      granularity: ctx.granularity,
      rangeMode: ctx.rangeMode,
      allowOpenRange: ctx.allowOpenRange,
    }, ctx.parseStrictISO);
    if (!dates) {
      flags.badInput = true;
    } else {
      const min = ctx.parseStrictISO(ctx.min);
      const max = ctx.parseStrictISO(ctx.max);
      const configuredToday = ctx.parseStrictISO(ctx.today);
      const now = configuredToday ?? calendarAnchor(ctx.now(), ctx.timeZone);
      const today = localDate(now.getFullYear(), now.getMonth(), now.getDate());
      const disabled = (date: Date): boolean => {
        if (ctx.disabledDateKeys.has(formatISO(date)) || ctx.disabledWeekdays.has(date.getDay())) {
          return true;
        }
        try {
          return Boolean(ctx.isDateDisabled?.(new Date(date.getTime())));
        } catch {
          return false;
        }
      };
      const validationDates = dates.map((date) =>
        resolveValidationDay(date, min, max, today, disabled, ctx),
      );
      if (min !== null && validationDates.some((date) => date < min)) {
        flags.rangeUnderflow = true;
        underflowMessage = () => ctx.localize('dateInputMinMessage', undefined, {
          min: ctx.displayDate(min),
        });
      }
      if (ctx.disablePast && validationDates.some((date) => date < today)) {
        flags.rangeUnderflow = true;
        underflowMessage ||= () => ctx.localize('dateInputPastDisabled');
      }
      if (max !== null && validationDates.some((date) => date > max)) {
        flags.rangeOverflow = true;
        overflowMessage = () => ctx.localize('dateInputMaxMessage', undefined, {
          max: ctx.displayDate(max),
        });
      }
      if (ctx.disableFuture && validationDates.some((date) => date > today)) {
        flags.rangeOverflow = true;
        overflowMessage ||= () => ctx.localize('dateInputFutureDisabled');
      }
      if (validationDates.some(disabled)) flags.customError = true;
      if (ctx.rangeMode && ctx.granularity === 'day' && dates.length === 2) {
        const length = inclusiveDayCount(dates[0]!, dates[1]!);
        const minimum = finiteCount(ctx.minRange, 0);
        const maximum = finiteCount(ctx.maxRange, 0);
        if (minimum > 0 && length < minimum) {
          flags.rangeUnderflow = true;
          underflowMessage ||= () => ctx.localize('durationInputMinimum', undefined, {
            min: formatDayDuration(minimum, ctx.effectiveLocale),
          });
        }
        if (maximum > 0 && length > maximum) {
          flags.rangeOverflow = true;
          overflowMessage ||= () => ctx.localize('durationInputMaximum', undefined, {
            max: formatDayDuration(maximum, ctx.effectiveLocale),
          });
        }
      }
    }
  }

  const configured = runFormValidators(
    ctx.validators,
    ctx.value,
    ctx.host,
    () => ctx.localize('dateInputInvalid'),
  );
  if (configured.flags) Object.assign(flags, configured.flags);

  let message: IntrinsicValidityMessage = '';
  if (configured.message) message = configured.message;
  else if (flags.badInput || flags.customError) message = () => ctx.localize('dateInputInvalid');
  else if (flags.rangeUnderflow) message = underflowMessage;
  else if (flags.rangeOverflow) message = overflowMessage;
  else if (flags.valueMissing) message = () => ctx.localize('fieldRequired');
  return { flags, message };
}
