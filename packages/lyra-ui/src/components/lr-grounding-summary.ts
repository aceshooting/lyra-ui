export type {} from './lr-citation-badge.js';
export type {} from './lr-empty.js';
export type {} from './lr-claim-evidence.js';
export * from './retrieval/grounding-summary/grounding-summary.class.js';
import { LyraGroundingSummary } from './retrieval/grounding-summary/grounding-summary.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-stat.js';
defineLazyChildren('grounding-summary', {
  empty: () => import('./lr-empty.js'),
  'claim-evidence': () => import('./lr-claim-evidence.js'),
  'citation-badge': () => import('./lr-citation-badge.js'),
});
defineElement('grounding-summary', LyraGroundingSummary);
