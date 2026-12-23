export type { LyraDateRangePreset } from './forms/date-picker/date-picker.class.js';
export type { LyraInputType } from './forms/input/input-shared.js';
export * from './layout/filter-bar/filter-bar.class.js';
export type {} from './lr-chip.js';
export type {} from './lr-chip-group.js';
export type {} from './lr-select.js';
export type {} from './lr-combobox.js';
export type {} from './lr-option.js';
export type {} from './lr-date-input.js';
export type {} from './lr-input.js';
export type {} from './lr-dropdown.js';
export type {} from './lr-dropdown-item.js';
export type {} from './lr-spinner.js';
import { LyraFilterBar } from './layout/filter-bar/filter-bar.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-button.js';

// Each filter type's control and the active-filter chips register the first time a bar renders them.
defineLazyChildren('filter-bar', {
  chip: () => import('./lr-chip.js'),
  'chip-group': () => import('./lr-chip-group.js'),
  select: () => import('./lr-select.js'),
  combobox: () => import('./lr-combobox.js'),
  option: () => import('./lr-option.js'),
  'date-input': () => import('./lr-date-input.js'),
  input: () => import('./lr-input.js'),
  dropdown: () => import('./lr-dropdown.js'),
  'dropdown-item': () => import('./lr-dropdown-item.js'),
  spinner: () => import('./lr-spinner.js'),
});
defineElement('filter-bar', LyraFilterBar);
