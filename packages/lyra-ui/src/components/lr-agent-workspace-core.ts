// Top-level registration entry for the Markdown Core variant of `<lr-agent-workspace>`.
// Choose either `components/lr-agent-workspace.js` or `components/lr-agent-workspace-core.js`
// once per custom element registry; both define the `lr-agent-workspace` tag.
export type { AgentRunCancelDetail } from './agent-tools/agent-run/agent-run.class.js';
export type { ContextInspectorRedaction } from './agent-tools/context-inspector/context-inspector.class.js';
export type { ToolTimelineApprovalDetail } from './agent-tools/tool-timeline/tool-timeline.class.js';
export type { ChatComposerWrap } from './conversation/chat-composer/chat-composer.class.js';
export type { MarkdownStreamingRender } from './conversation/markdown/markdown-shared.js';
export type { ContextMeterTone } from './data/context-meter/context-meter.class.js';
export type { BadgeVariant } from './overlays/badge/badge.class.js';
export type { RetrievalResultsSelectDetail } from './retrieval/retrieval-results/retrieval-results.class.js';
export type { ChatComposerStatus } from '../internal/chat-composer-status.js';
export type {
  AgentRunMetric,
  ContextInspectorSegment,
  LyraAgentWorkspaceEventMap,
  ToolTimelineEntry,
} from './conversation/agent-workspace/agent-workspace.class.js';
export * from './conversation/agent-workspace/agent-workspace-core-register.js';
