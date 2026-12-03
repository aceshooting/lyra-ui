import { defineLazyChildren } from '../internal/lazy-children.js';
export type { CalendarMode, WeekdayFormat } from '../internal/calendar-core.js';
export * from './forms/date-picker/date-picker.class.js';
import { LyraDatePicker } from './forms/date-picker/date-picker.class.js';
import { defineElement } from '../internal/prefix.js';
defineLazyChildren('date-picker', { 'time-input': () => import('./lr-time-input.js') });
defineElement('date-picker', LyraDatePicker);
