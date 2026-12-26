import type { LyraGraphSource } from '../../../data-sources.js';
import {
  collectionTruncationWarningKey,
  snapshotPublicCollection,
  type CollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import { literalSetConverter, optionalLiteralSetConverter } from '../../../internal/converters.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import type {
  D3AnyModules,
  D3Modules,
  D3PresetModules,
  D3SimulationLinkDatum,
  D3SimulationNodeDatum,
} from './graph-loader.js';
import type {
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
  LyraGraphView,
  NormalizedGraphModel,
} from './graph-model.js';

/** Complete host-owned node/edge catalog with bounded graph scenes. Source edges require stable IDs. */
export type GraphSource = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
export type LyraGraphPickKind = 'node' | 'link';
/** See `nodeLabels`'s own doc for the per-renderer default when unset. */
export type LyraGraphNodeLabelsMode = 'always' | 'zoom' | 'none';
export type LyraGraphLayout = 'force' | 'layered' | 'preset';
export type LyraGraphRenderer = 'svg' | 'canvas';
export type LyraGraphSelectionMode = 'none' | 'single' | 'multiple';
/** See `fitTo`'s own doc. `'none'` keeps the numeric `width`/`height` as the drawing space;
 *  `'container'` measures the host's own content box instead. */
export type LyraGraphFit = 'none' | 'container';

export const GRAPH_LAYOUT = literalSetConverter<LyraGraphLayout>(
  ['force', 'layered', 'preset'],
  'force',
);
export const GRAPH_VIEW = literalSetConverter<LyraGraphView>(['2d', '3d', 'list'], '2d');
export const GRAPH_RENDERER = literalSetConverter<LyraGraphRenderer>(['svg', 'canvas'], 'svg');
export const GRAPH_SELECTION_MODE = literalSetConverter<LyraGraphSelectionMode>(
  ['none', 'single', 'multiple'],
  'none',
);
export const GRAPH_FIT = literalSetConverter<LyraGraphFit>(['none', 'container'], 'none');
export const GRAPH_NODE_LABELS = optionalLiteralSetConverter<LyraGraphNodeLabelsMode>([
  'always',
  'zoom',
  'none',
]);

/** Entries kept per assignment; graphs commonly hold about twice as many edges as nodes. */
const GRAPH_COLLECTION_ENTRY_LIMITS = { nodes: 10_000, edges: 20_000 } as const;
/** Raised value-node budget so full arrays of multi-field records never truncate under the 50k default. */
const GRAPH_COLLECTION_VALUE_CEILING = 160_000;

export const EMPTY_GRAPH_COLLECTION: readonly never[] = Object.freeze([]);

export interface OwnedGraphCollectionState<T> {
  source?: WeakRef<object> | { readonly primitive: unknown };
  retained: readonly T[];
  truncation?: CollectionTruncation;
}

export function assignOwnedGraphCollection<T>(
  host: Pick<HTMLElement, 'localName' | 'ownerDocument'> & {
    requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  },
  property: 'nodes' | 'edges',
  value: readonly T[],
  state: OwnedGraphCollectionState<T>,
): void {
  if (
    state.source &&
    (('primitive' in state.source
      ? Object.is(value, state.source.primitive)
      : value !== undefined && Object.is(value, state.source.deref())) ||
      Object.is(value, state.retained))
  ) {
    return;
  }
  const previous = state.retained;
  let truncation: CollectionTruncation | undefined;
  const snapshot = snapshotPublicCollection(value, host.ownerDocument?.defaultView, {
    ceilings: {
      entries: GRAPH_COLLECTION_ENTRY_LIMITS[property],
      nodes: GRAPH_COLLECTION_VALUE_CEILING,
    },
    onTruncate: (report) => {
      truncation = report;
    },
  }) as readonly T[];
  state.truncation = truncation;
  if (truncation && DEV_DIAGNOSTICS) {
    devWarnOnce(
      collectionTruncationWarningKey(host.localName, property),
      `<${host.localName}>: '${property}' kept ${truncation.retained} of ${truncation.source} entries, the ` +
        `${truncation.kept}; an assignment keeps at most ${GRAPH_COLLECTION_ENTRY_LIMITS[property]} ${property} and ` +
        `${GRAPH_COLLECTION_VALUE_CEILING} values, and drops values it cannot copy.`,
    );
  }
  state.source =
    (typeof value === 'object' && value !== null) || typeof value === 'function'
      ? new WeakRef(value as object)
      : { primitive: value };
  state.retained = snapshot;
  host.requestUpdate(property, previous);
}

export function hasD3ForceModules(modules: D3AnyModules | undefined): modules is D3Modules {
  return Boolean(
    modules &&
      typeof (modules as Partial<D3Modules>).forceSimulation === 'function' &&
      typeof (modules as Partial<D3Modules>).forceLink === 'function' &&
      typeof (modules as Partial<D3Modules>).forceManyBody === 'function',
  );
}

export const defaultLoadD3 = (): Promise<D3Modules | null> =>
  import('./graph-loader.js').then((mod) => mod.loadD3());

export const defaultLoadD3Preset = (): Promise<D3PresetModules | null> =>
  import('./graph-loader.js').then((mod) => mod.loadD3Preset());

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
