export * from './forms/period-picker/period-picker.class.js';
import { LyraPeriodPicker } from './forms/period-picker/period-picker.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

// The date picker registers the first time the period dialog opens.
defineLazyChildren('period-picker', {
  'date-picker': () => import('./lr-date-picker.js'),
});
defineElement('period-picker', LyraPeriodPicker);
