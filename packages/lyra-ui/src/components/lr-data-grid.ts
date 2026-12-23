export type { LyraPaginationFormat } from './data/pagination/pagination.class.js';
export type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../internal/clipboard.js';
export * from './data/data-grid/data-grid.class.js';
export type {} from './lr-pagination.js';
export type {} from './lr-empty.js';
import { LyraDataGrid } from './data/data-grid/data-grid.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// The pager and built-in error empty state register on first use.
defineLazyChildren('data-grid', {
  pagination: () => import('./lr-pagination.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('data-grid', LyraDataGrid);
