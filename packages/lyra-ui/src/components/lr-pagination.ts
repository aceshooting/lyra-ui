import { defineLazyChildren } from '../internal/lazy-children.js';
export * from './data/pagination/pagination.class.js';
import { defineElement } from '../internal/prefix.js';
import { LyraPagination } from './data/pagination/pagination.class.js';

defineLazyChildren('pagination', { 'number-input': () => import('./lr-number-input.js') });
defineElement('pagination', LyraPagination);

