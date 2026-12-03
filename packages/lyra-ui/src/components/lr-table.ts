export type { LyraPaginationFormat } from './data/pagination/pagination.class.js';
export * from './data/table/table.class.js';
import { LyraTable } from './data/table/table.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-empty.js';
import './lr-spinner.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Register the localized number editor, pager and skeletons when their elements first render.
defineLazyChildren('table', {
  'number-input': () => import('./lr-number-input.js'),
  pagination: () => import('./lr-pagination.js'),
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('table', LyraTable);
