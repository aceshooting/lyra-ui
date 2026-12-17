import type { LyraGraphSource } from '../../../data-sources.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import type { LyraGraphCommunity, LyraGraphEdge, LyraGraphNode, LyraGraphView } from './graph-model.js';

/** Complete host-owned node/edge catalog with bounded graph scenes. Source edges require stable IDs. */
export type GraphSource = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
export type LyraGraphPickKind = 'node' | 'link';
/** See `nodeLabels`'s own doc for the per-renderer default when unset. */
export type LyraGraphNodeLabelsMode = 'always' | 'zoom' | 'none';

/** Public inputs read by the graph's controllers. The navigator also owns global page changes. */
export interface GraphHost extends HTMLElement, Pick<LyraElement,
  'addController' | 'removeController' | 'renderRoot' | 'requestUpdate' | 'updateComplete' | 'hasUpdated' | 'strings'> {
  readonly graphSource?: GraphSource;
  readonly graphColumns?: LyraGraphColumns;
  sourcePage: number;
  readonly sourcePageSize: number;
  readonly sourceTotal: number | null;
  readonly nodes: readonly LyraGraphNode[];
  readonly edges: readonly LyraGraphEdge[];
  readonly communities: readonly LyraGraphCommunity[];
  readonly nodeTypes: readonly LyraNodeTypeStyle[];
  readonly hiddenTypes: readonly string[];
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly dimmedNodeIds: readonly string[];
  readonly dimmedEdgeIds: readonly string[];
  readonly width: number | string;
  readonly height: number | string;
  readonly fitTo: string;
  readonly layout: string;
  readonly renderer: string;
  readonly view: LyraGraphView;
  readonly label: string | null;
  readonly accessibleLabel: string | null;
  readonly focusNodeId: string | null;
  readonly nodeLabels?: LyraGraphNodeLabelsMode;
  readonly selectionMode: string;
  readonly withEdgeLabels: boolean;
}

export type EdgeDetail = { sourceNodeId: string; targetNodeId: string; edgeId?: string };
type GraphNotifications = {
  'lr-community-activate': CustomEvent<{ communityId: string }>;
  'lr-node-activate': CustomEvent<{ nodeId: string; x: number; y: number; z?: number }>;
  'lr-selection-change': CustomEvent<{ selectedNodeIds: readonly string[]; selectedEdgeIds: readonly string[] }>;
  'lr-viewport-change': CustomEvent<{ zoom: number; x: number; y: number }>;
} & Record<'lr-edge-enter' | 'lr-edge-leave' | 'lr-edge-activate', CustomEvent<EdgeDetail>>
  & Record<'lr-node-enter' | 'lr-node-leave' | 'lr-node-expand', CustomEvent<{ nodeId: string }>>;

export interface GraphMessages {
  readonly localize: LyraElement['localize'];
  readonly emit: LyraElement<GraphNotifications>['emit'];
  locale(): string;
  direction(): 'ltr' | 'rtl';
}
