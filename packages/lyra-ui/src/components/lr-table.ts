export type { LyraPaginationFormat } from './data/pagination/pagination.class.js';
export * from './data/table/table.class.js';
export type {} from './lr-empty.js';
export type {} from './lr-spinner.js';
import { LyraTable } from './data/table/table.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Register conditional states, the localized number editor, pager and skeletons on first render.
defineLazyChildren('table', {
  empty: () => import('./lr-empty.js'),
  spinner: () => import('./lr-spinner.js'),
  'number-input': () => import('./lr-number-input.js'),
  pagination: () => import('./lr-pagination.js'),
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('table', LyraTable);
