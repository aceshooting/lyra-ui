import type { LyraGraphSource } from '../../../data-sources.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import type { D3SimulationLinkDatum, D3SimulationNodeDatum } from './graph-loader.js';
import type { LyraGraphCommunity, LyraGraphEdge, LyraGraphNode, LyraGraphView, NormalizedGraphModel } from './graph-model.js';

/** Complete host-owned node/edge catalog with bounded graph scenes. Source edges require stable IDs. */
export type GraphSource = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
export type LyraGraphPickKind = 'node' | 'link';
/** See `nodeLabels`'s own doc for the per-renderer default when unset. */
export type LyraGraphNodeLabelsMode = 'always' | 'zoom' | 'none';

export interface SimNode extends Omit<LyraGraphNode, 'x' | 'y'>, D3SimulationNodeDatum {}
export type SimLink = Omit<LyraGraphEdge, 'source' | 'target'> &
  D3SimulationLinkDatum<SimNode> & {
    /** A missing target becomes a non-simulated dead-end stub that follows its source each
     * tick. */
    dangling?: boolean;
  };

export type BrowserWindow = Window & typeof globalThis;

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

/** Narrow viewport surface shared with lazy 2D modules without creating circular imports. */
export interface GraphViewportCore {
  readonly ownerWindow: BrowserWindow | undefined;
  readonly safeWidth: number;
  readonly safeHeight: number;
  visible: boolean;
  readonly d3?: import('./graph-loader.js').D3AnyModules;
  readonly isDragging: boolean;
  readonly isPanning: boolean;
  readonly isCameraTweening: boolean;
  computedStyle(): CSSStyleDeclaration;
  syncHostResizeObserver(): void;
}

/** Narrow scene surface shared with lazy 2D modules without creating circular imports. */
export interface GraphSceneCore {
  readonly safeSeed: number | undefined;
  readonly safeChargeStrength: number;
  readonly safeLinkDistance: number;
  readonly simNodes: SimNode[];
  readonly simLinks: SimLink[];
  readonly catalogModel: NormalizedGraphModel;
  simNodeById: Map<string, SimNode>;
  danglingLinks: SimLink[];
  lastPositionById: Map<string, { x: number; y: number }>;
  lastPositionRefs: { x: number; y: number }[];
  layoutRevision: number;
  pendingPresetFit: boolean;
  boundNodeEls: WeakSet<Element>;
  edgeLabelWidthCache: Map<string, number>;
  edgeLabelMeasureCanvas?: HTMLCanvasElement;
  edgeLabelMeasureCtx?: CanvasRenderingContext2D | null;
  readonly linkPaintVisibilityCache: Map<string, boolean>;
  readonly resolvedCssColorCache: Map<string, string>;
  navigableLinksCache?: SimLink[];
  visibleCommunitiesCache?: { community: LyraGraphCommunity; members: SimNode[] }[];
  nodeRadius(n: LyraGraphNode): number;
  safeLinkWidth(link: Pick<LyraGraphEdge, 'width'>): number;
  isInteractiveLink(link: SimLink, resolveColor: (value: string) => string, defaultPaint: string): boolean;
  visibleNodes(): readonly LyraGraphNode[];
  withCanvasColorResolver<T>(callback: (resolve: (value: string) => string) => T): T;
  linkKey(link: SimLink): string;
  nodeTooltipText(node: LyraGraphNode): string;
  linkTooltipText(link: SimLink): string;
  edgeLabelFontPx(): number;
  graphItemCount(): number;
  normalizedGraphItem(index?: number): number;
}
