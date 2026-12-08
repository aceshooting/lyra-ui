export type {} from './lr-details.js';
export * from './agent-tools/policy-summary/policy-summary.class.js';
import { LyraPolicySummary } from './agent-tools/policy-summary/policy-summary.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-badge.js';
import './lr-empty.js';
defineLazyChildren('policy-summary', { details: () => import('./lr-details.js') });
defineElement('policy-summary', LyraPolicySummary);
