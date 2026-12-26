export type { LyraTableEventMap } from './data/table/table-support.js';
export * from './retrieval/knowledge-base/knowledge-base.class.js';
export type {} from './lr-badge.js';
export type {} from './lr-stat.js';
export type {} from './lr-dropdown.js';
export type {} from './lr-button.js';
import { LyraKnowledgeBase } from './retrieval/knowledge-base/knowledge-base.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-table.js';
// Register conditional toolbar, summary, and row-cell children on first use.
defineLazyChildren('knowledge-base', {
  badge: () => import('./lr-badge.js'),
  stat: () => import('./lr-stat.js'),
  dropdown: () => import('./lr-dropdown.js'),
  button: () => import('./lr-button.js'),
});
defineElement('knowledge-base', LyraKnowledgeBase);
