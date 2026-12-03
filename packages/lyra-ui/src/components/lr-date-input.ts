export type { DateRange, LyraDatePickerDayContent, LyraDatePickerDisabledDates, LyraDatePickerFirstDayOfWeek, LyraDatePickerGranularity, LyraDatePickerPageBy, LyraDateRangePreset } from './forms/date-picker/date-picker.class.js';
export type { WeekdayFormat } from '../internal/calendar-core.js';
export * from './forms/date-picker/date-input.class.js';
import { LyraDateInput } from './forms/date-picker/date-input.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('date-input', { 'date-picker': () => import('./lr-date-picker.js') });
defineElement('date-input', LyraDateInput);
