export * from './forms/period-picker/period-picker.class.js';
import { LyraPeriodPicker } from './forms/period-picker/period-picker.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

// Register each calendar control when its view first opens.
defineLazyChildren('period-picker', {
  'known-date': () => import('./lr-known-date.js'),
  'date-picker': () => import('./lr-date-picker.js'),
});
defineElement('period-picker', LyraPeriodPicker);
