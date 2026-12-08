export type {} from './lr-markdown.js';
export type {} from './lr-empty.js';
export type {} from './lr-citation-badge.js';
export type {} from './lr-source-list.js';
export type {} from './lr-source-card.js';
export type {} from './lr-spinner.js';
export type {} from './lr-button.js';
export type { SourceCardOpenDetail } from './retrieval/source-card/source-card.class.js';
export * from './retrieval/rag-answer/rag-answer.class.js';
import { LyraRagAnswer } from './retrieval/rag-answer/rag-answer.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Conditional child elements register on first render of the state that uses them.
defineLazyChildren('rag-answer', {
  markdown: () => import('./lr-markdown.js'),
  empty: () => import('./lr-empty.js'),
  'citation-badge': () => import('./lr-citation-badge.js'),
  'source-list': () => import('./lr-source-list.js'),
  'source-card': () => import('./lr-source-card.js'),
  spinner: () => import('./lr-spinner.js'),
  button: () => import('./lr-button.js'),
  'grounding-summary': () => import('./lr-grounding-summary.js'),
});
defineElement('rag-answer', LyraRagAnswer);
