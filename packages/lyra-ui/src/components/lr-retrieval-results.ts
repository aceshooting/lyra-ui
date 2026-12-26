export type {} from './lr-checkbox.js';
export type {} from './lr-spinner.js';
export type {} from './lr-empty.js';
export * from './retrieval/retrieval-results/retrieval-results.class.js';
import { LyraRetrievalResults } from './retrieval/retrieval-results/retrieval-results.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-chunk-inspector.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Selection checkboxes, loading/empty chrome, the virtualizer and the source pager register on first use.
defineLazyChildren('retrieval-results', {
  checkbox: () => import('./lr-checkbox.js'),
  spinner: () => import('./lr-spinner.js'),
  empty: () => import('./lr-empty.js'),
  'virtual-list': () => import('./lr-virtual-list.js'),
  pagination: () => import('./lr-pagination.js'),
});
defineElement('retrieval-results', LyraRetrievalResults);
