// policy-allow(component-dependency: lr-icon): the composed <lr-icon-button> reaches this graph
// through its LEAN registration entry, which deliberately registers only that tag. <lr-icon> is
// reachable from lr-icon-button's class module only when its `icon`/`src` attribute is set, and
// nothing here sets either -- every composed icon button slots its own SVG. Registering <lr-icon>
// here would put the icon implementation plus its unreachable sanitizer chunk back into every
// consumer's graph, which is exactly what the lean entry exists to avoid -- see
// icon-button-register.ts's own header comment for the full trade.
export type { AgentStatusPresentation } from './agent-tools/agent-status-presentation.js';
export type { ToolTimelineActivateDetail, ToolTimelineApprovalDetail, ToolTimelineEntry, ToolTimelineRenderErrorDetail } from './agent-tools/tool-timeline/tool-timeline.class.js';
export * from './agent-tools/evaluation-run/evaluation-run.class.js';
export type {} from './lr-empty.js';
export type {} from './lr-details.js';
export type {} from './lr-badge.js';
import './lr-live-region.js';
import './lr-progress-bar.js';
import { LyraEvalRun } from './agent-tools/evaluation-run/evaluation-run.class.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { defineElement } from '../internal/prefix.js';

defineLazyChildren('eval-run', {
  empty: () => import('./lr-empty.js'),
  details: () => import('./lr-details.js'),
  badge: () => import('./lr-badge.js'),
});
defineElement('eval-run', LyraEvalRun);
