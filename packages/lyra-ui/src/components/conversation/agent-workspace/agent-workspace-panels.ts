import { defineLazyChildren } from '../../../internal/lazy-children.js';

// Each details panel registers the first time the workspace has data for it.
defineLazyChildren('agent-workspace', {
  'agent-run': () => import('../../lr-agent-run.js'),
  'tool-timeline': () => import('../../lr-tool-timeline.js'),
  'retrieval-results': () => import('../../lr-retrieval-results.js'),
  'grounding-summary': () => import('../../lr-grounding-summary.js'),
  'context-inspector': () => import('../../lr-context-inspector.js'),
});
