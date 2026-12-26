export type { BadgeVariant } from './overlays/badge/badge.class.js';
export * from './agent-tools/agent-run/agent-run.class.js';
import './lr-badge.js';
import './lr-live-region.js';
import { LyraAgentRun } from './agent-tools/agent-run/agent-run.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('agent-run', {
  empty: () => import('./lr-empty.js'),
  'generation-metrics': () => import('./lr-generation-metrics.js'),
  'usage-badge': () => import('./lr-usage-badge.js'),
  'task-list': () => import('./lr-task-list.js'),
});
defineElement('agent-run', LyraAgentRun);
