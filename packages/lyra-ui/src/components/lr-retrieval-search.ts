export type {} from './lr-segmented.js';
export type {} from './lr-chip.js';
export type {} from './lr-chip-group.js';
export type {} from './lr-spinner.js';
export type {} from './lr-empty.js';
export * from './retrieval/retrieval-search/retrieval-search.class.js';
import { LyraRetrievalSearch } from './retrieval/retrieval-search/retrieval-search.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-input.js';
defineLazyChildren('retrieval-search', {
  segmented: () => import('./lr-segmented.js'),
  chip: () => import('./lr-chip.js'),
  'chip-group': () => import('./lr-chip-group.js'),
  spinner: () => import('./lr-spinner.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('retrieval-search', LyraRetrievalSearch);
