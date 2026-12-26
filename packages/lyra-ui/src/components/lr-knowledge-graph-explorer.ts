export type { LyraEntity } from './retrieval/entity-card/entity-card.class.js';
export type { LyraGraphCamera, LyraGraphCommunity, LyraGraphEdge, LyraGraphNode, LyraGraphView } from './retrieval/graph/graph-model.js';
export type { LyraGraphNodeRenderErrorDetail, LyraGraphNodeRenderer } from './retrieval/graph/graph-node-renderer.js';
export type { GraphSource, LyraGraphFit, LyraGraphNodeLabelsMode, LyraGraphRenderer } from './retrieval/graph/graph.class.js';
export type { Engine3dFallbackDetail, Engine3dPreference } from '../internal/engine-3d.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export type {} from './lr-chip.js';
export type {} from './lr-popover.js';
export type {} from './lr-button.js';
export * from './retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js';
import { LyraKnowledgeGraphExplorer } from './retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-graph.js';
import './lr-graph-legend.js';
import './lr-input.js';
defineLazyChildren('knowledge-graph-explorer', {
  chip: () => import('./lr-chip.js'),
  button: () => import('./lr-button.js'),
});
defineLazyChildren('knowledge-graph-explorer-popover', {
  popover: () => import('./lr-popover.js'),
});
defineElement('knowledge-graph-explorer', LyraKnowledgeGraphExplorer);
