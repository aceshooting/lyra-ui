import {
  ENGINE_3D_REASON_MESSAGE,
  ENGINE_3D_SHOWING_MESSAGE,
  type Engine3dFallbackDetail,
  type Engine3dMessageKey,
} from '../../../internal/engine-3d.js';
import { finiteRange } from '../../../internal/numbers.js';
import { normalizeGraphCurvature } from './graph-curvature.js';
import { largeDataPage } from '../../../internal/typed-columns.js';
import type { GraphEngineColumnData, GraphEngineColumnItem, GraphEngineColumns } from './graph-engine-columns.js';
import type { GraphEngineAdapterServices } from './graph-engine-adapter.js';
import type { GraphMessages } from './graph-host.js';
import {
  categoricalPaletteColor,
  graphLinkIdentity,
  sanitizeNodeColor,
  type LyraGraphCamera,
  type LyraGraphCommunity,
  type LyraGraphEdge,
  type LyraGraphNode,
  type LyraGraphPosition,
  type LyraGraphView,
  type NormalizedGraphModel,
} from './graph-model.js';
import type { LyraGraphNodeRenderErrorDetail, LyraGraphNodeRenderer } from './graph-node-renderer.js';
import type { GraphBuiltin3dPaint, SpatialHit, SpatialViewport, SpatialWorldNode } from './graph-spatial-camera.js';
import { spatialNodePosition } from './graph-spatial-model.js';

export interface GraphSpatialHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly accessibleLabel: string | null;
  readonly label: string | null;
  readonly camera?: LyraGraphCamera;
  readonly engine?: string;
  readonly nodeRenderer?: LyraGraphNodeRenderer | null;
  readonly glow?: boolean;
  view: LyraGraphView;
  readonly hiddenTypes: readonly string[];
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly dimmedNodeIds: readonly string[];
  readonly dimmedEdgeIds: readonly string[];
  readonly focusNodeId: string | null;
  readonly selectionMode: string;
  readonly nodeLabels?: string;
  readonly withEdgeLabels: boolean;
  readonly edgeLabelMinZoom: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

export type SpatialListItem =
  | { readonly kind: 'node'; readonly node: LyraGraphNode }
  | { readonly kind: 'link'; readonly edge: LyraGraphEdge }
  | { readonly kind: 'community'; readonly community: LyraGraphCommunity };

export interface SpatialWorldScene {
  readonly world: SpatialWorldNode[];
  readonly worldById: Map<string, SpatialWorldNode>;
  readonly nodeIndexById: Map<string, number>;
  readonly edges: readonly LyraGraphEdge[];
  readonly communityCounts: Map<string, number>;
  readonly items: SpatialListItem[];
}

/** Projects a normalized graph model into visible spatial nodes, edges, communities, and list rows. */
export function buildSpatialWorldScene(
  model: NormalizedGraphModel,
  hiddenTypes: readonly string[],
  nodeShape: (node: LyraGraphNode) => SpatialWorldNode['shape'],
): SpatialWorldScene {
  const hidden = new Set(hiddenTypes);
  const allIds = new Set(model.nodes.map((node) => node.id));
  const world: SpatialWorldNode[] = model.nodes
    .filter((node) => node.type == null || !hidden.has(node.type))
    .map((node) => ({
      node,
      position: spatialNodePosition(node),
      radius: finiteRange(node.radius ?? 15, 15, 6, 24),
      shape: nodeShape(node),
    }));
  const worldById = new Map(world.map((node) => [node.node.id, node]));
  const nodeIndexById = new Map(world.map((node, index) => [node.node.id, index]));
  const edges = model.links.filter(
    (edge) => worldById.has(edge.source) && (worldById.has(edge.target) || !allIds.has(edge.target)),
  );
  const communityMembers = new Map<string, Set<string>>();
  for (const { node } of world) {
    if (!node.communityId) continue;
    let members = communityMembers.get(node.communityId);
    if (!members) communityMembers.set(node.communityId, (members = new Set()));
    members.add(node.id);
  }
  const communityCounts = new Map<string, number>();
  const communities = model.communities.filter((community) => {
    const members = communityMembers.get(community.id) ?? new Set<string>();
    for (const id of community.memberIds) if (worldById.has(id)) members.add(id);
    communityCounts.set(community.id, members.size);
    return members.size > 0;
  });
  const items: SpatialListItem[] = [
    ...world.map(({ node }): SpatialListItem => ({ kind: 'node', node })),
    ...edges.map((edge): SpatialListItem => ({ kind: 'link', edge })),
    ...communities.map((community): SpatialListItem => ({ kind: 'community', community })),
  ];
  return { world, worldById, nodeIndexById, edges, communityCounts, items };
}

export interface GraphSpatialOptions {
  readonly repaint: () => void;
  readonly columns?: () => GraphEngineColumns | undefined;
  readonly sourceMode?: () => boolean;
  readonly nodeRenderError?: (detail: LyraGraphNodeRenderErrorDetail) => void;
  readonly effectNotice?: (key: 'graphCustomNodesUnavailable' | 'graphGlowUnavailable') => void;
  readonly engineFallback?: (detail: Engine3dFallbackDetail) => void;
  readonly engineMessage?: (key: Engine3dMessageKey) => string;
  readonly engineServices?: GraphEngineAdapterServices;
  readonly categoryColors: () => readonly string[];
  readonly model: () => NormalizedGraphModel;
  readonly locale: () => string;
  readonly direction: () => 'ltr' | 'rtl';
  readonly pageText: (values: Record<string, string | number>) => string;
  readonly viewport: () => SpatialViewport;
  readonly messages: () => Readonly<Record<string, string>>;
  readonly communityText: (values: Record<string, string | number>) => string;
  readonly nodeText: (node: LyraGraphNode) => string;
  readonly edgeText: (edge: LyraGraphEdge) => string;
  readonly nodeTooltip: (node: LyraGraphNode) => string;
  readonly edgeTooltip: (edge: LyraGraphEdge) => string;
  readonly nodeShape: (node: LyraGraphNode) => SpatialWorldNode['shape'];
  readonly paint: (nodes: readonly SpatialWorldNode[], edges: readonly LyraGraphEdge[]) => GraphBuiltin3dPaint;
  readonly activate: (hit: SpatialHit, event: MouseEvent | KeyboardEvent) => void;
  readonly expand: (id: string) => void;
  readonly hover: (phase: 'enter' | 'leave', hit: SpatialHit) => void;
  readonly community: (community: LyraGraphCommunity) => void;
  readonly cameraChanged: (camera: LyraGraphCamera) => void;
  readonly viewChanged: () => void;
  readonly unavailable: () => void;
  readonly clearSelection: () => void;
  readonly afterUpdate: (callback: () => void, key: string) => void;
}

export interface GraphSpatialBridgeContext {
  readonly messages: GraphMessages;
  readonly repaint: () => void;
  readonly model: () => NormalizedGraphModel;
  readonly columns: () => GraphEngineColumns | undefined;
  readonly sourceMode: () => boolean;
  readonly sourceDiagramBlocked: () => boolean;
  readonly viewport: () => SpatialViewport;
  readonly computedStyle: () => CSSStyleDeclaration;
  readonly withCanvasColorResolver: <T>(callback: (resolve: (value: string) => string) => T) => T;
  readonly nodeAccessibleText: (node: LyraGraphNode) => string;
  readonly linkAccessibleText: (edge: LyraGraphEdge) => string;
  readonly nodeTooltipText: (node: LyraGraphNode) => string;
  readonly linkTooltipText: (edge: LyraGraphEdge) => string;
  readonly nodeShape: (node: LyraGraphNode) => SpatialWorldNode['shape'];
  readonly nodeFill: (node: LyraGraphNode) => string | undefined;
  readonly isInteractiveLink: (edge: LyraGraphEdge, resolve: (value: string) => string, defaultPaint: string) => boolean;
  readonly edgeLabelFontPx: () => number;
  readonly position: (id: string) => LyraGraphPosition | undefined;
  readonly selectionActionAuthority: () => () => boolean;
  readonly emitSelectionIntent: (kind: 'node' | 'link', id: string, toggle: boolean) => void;
  readonly onLinkClick: (edge: LyraGraphEdge, event: MouseEvent | KeyboardEvent) => void;
  readonly onCommunityClick: (community: LyraGraphCommunity) => void;
  readonly emitEdgeHover: (phase: 'enter' | 'leave', edge: LyraGraphEdge) => void;
  readonly clearSelection: () => void;
  readonly announceAssertive: (message: string) => void;
  readonly emitEngineFallback: (detail: Engine3dFallbackDetail) => void;
  readonly emitNodeRenderError: (detail: LyraGraphNodeRenderErrorDetail) => void;
  readonly emitCameraChange: (camera: LyraGraphCamera) => void;
  readonly emitViewChange: () => void;
  readonly afterUpdate: (callback: () => void, key: string) => void;
}

/** Builds spatial controller options inside the lazy spatial chunk so the eager bridge stays minimal. */
export function createSpatialControllerOptions(context: GraphSpatialBridgeContext): GraphSpatialOptions {
  const localize = context.messages.localize;
  const spatialMessages = (): Readonly<Record<string, string>> => ({
    customError: localize('graphCustomNodesError'),
    customUnavailable: localize('graphCustomNodesUnavailable'),
    glowUnavailable: localize('graphGlowUnavailable'),
    controls: localize('graphSpatialControls'),
    view3d: localize('graphView3d'),
    viewList: localize('graphViewList'),
    fit: localize('graphFit'),
    left: localize('graphOrbitLeft'),
    right: localize('graphOrbitRight'),
    up: localize('graphOrbitUp'),
    down: localize('graphOrbitDown'),
    instructions: localize('graphSpatialInstructions'),
    unavailable: localize('graphSpatialUnavailable'),
    zoomIn: localize('zoomIn'),
    zoomOut: localize('zoomOut'),
    previous: localize('previous'),
    next: localize('next'),
    dataList: localize('graphDataList'),
    noData: localize('noData'),
  });
  return {
    repaint: context.repaint,
    model: context.model,
    columns: context.columns,
    sourceMode: context.sourceMode,
    engineFallback: (detail) => {
      context.emitEngineFallback(detail);
      context.announceAssertive(localize('sentencePair', undefined, {
        first: localize(ENGINE_3D_REASON_MESSAGE[detail.reason]),
        second: localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]),
      }));
    },
    engineMessage: (key: Engine3dMessageKey) => localize(key),
    nodeRenderError: (detail) => {
      context.emitNodeRenderError(detail);
      context.announceAssertive(localize('graphCustomNodesError'));
    },
    effectNotice: (key) => context.announceAssertive(localize(
      key === 'graphGlowUnavailable' ? 'graphGlowUnavailable' : 'graphCustomNodesUnavailable',
    )),
    categoryColors: () => context.withCanvasColorResolver((resolve) =>
      Array.from({ length: 8 }, (_, index) => resolve(categoricalPaletteColor(index)))),
    locale: () => context.messages.locale(),
    direction: () => context.messages.direction(),
    pageText: (values) => localize('graphSpatialPage', undefined, values),
    viewport: context.viewport,
    messages: spatialMessages,
    communityText: (values) => localize('graphCommunity', undefined, values),
    nodeText: context.nodeAccessibleText,
    edgeText: context.linkAccessibleText,
    nodeTooltip: context.nodeTooltipText,
    edgeTooltip: context.linkTooltipText,
    nodeShape: context.nodeShape,
    paint: (nodes, edges) => context.withCanvasColorResolver((resolve) => {
      const css = context.computedStyle();
      const nodeDefault = css.getPropertyValue('--lr-graph-node-fill').trim() || css.getPropertyValue('--lr-color-brand').trim();
      const edgeDefault = css.getPropertyValue('--lr-graph-edge-color').trim() || css.getPropertyValue('--lr-color-border').trim();
      const rawDimmed = css.getPropertyValue('--lr-graph-dimmed-opacity').trim();
      return {
        nodes: new Map(nodes.map(({ node }) => [node.id, resolve(context.nodeFill(node) ?? nodeDefault)])),
        edges: new Map(edges.map((edge) => [graphLinkIdentity(edge), resolve(sanitizeNodeColor(edge.color) ?? edgeDefault)])),
        visibleEdges: new Set(edges.filter((edge) => context.isInteractiveLink(edge, resolve, edgeDefault)).map(graphLinkIdentity)),
        text: resolve(css.getPropertyValue('--lr-color-text').trim()),
        labelHalo: resolve(css.getPropertyValue('--lr-color-surface').trim()),
        selected: resolve(css.getPropertyValue('--lr-graph-selected-color').trim() || css.getPropertyValue('--lr-color-success').trim()),
        font: css.getPropertyValue('--lr-font').trim() || css.fontFamily,
        fontSize: context.edgeLabelFontPx(),
        dimmedOpacity: finiteRange(rawDimmed === '' ? Number.NaN : Number(rawDimmed), 0.35, 0, 1),
      };
    }),
    activate: (hit, event) => {
      if (context.sourceDiagramBlocked()) return;
      if (hit.kind === 'node') {
        const position = context.position(hit.id);
        if (!position) return;
        const current = context.selectionActionAuthority();
        context.messages.emit('lr-node-activate', { nodeId: hit.id, ...position });
        if (current()) context.emitSelectionIntent('node', hit.id, event.ctrlKey || event.metaKey);
      } else context.onLinkClick(hit.edge, event);
    },
    expand: (nodeId) => context.messages.emit('lr-node-expand', { nodeId }),
    hover: (phase, hit) => {
      if (hit.kind === 'node') {
        context.messages.emit(phase === 'enter' ? 'lr-node-enter' : 'lr-node-leave', { nodeId: hit.id });
      } else {
        context.emitEdgeHover(phase, hit.edge);
      }
    },
    community: context.onCommunityClick,
    cameraChanged: context.emitCameraChange,
    viewChanged: context.emitViewChange,
    unavailable: () => context.announceAssertive(localize('graphSpatialUnavailable')),
    clearSelection: context.clearSelection,
    afterUpdate: context.afterUpdate,
  };
}

interface GraphEngineColumnSceneData extends GraphEngineColumnData {
  readonly spatialAppearance: { readonly sizeUnits: 'world'; readonly nodeShapes: Uint8Array };
  /** Retained for component-resolved edge paint; the renderer receives resolved appearance colors. */
  readonly edgeCategories?: Uint16Array;
}

export interface GraphEngineColumnScene {
  readonly data: GraphEngineColumnSceneData;
  /** Engine node/edge row to original column row; filtering never changes semantic identity. */
  readonly nodeRows: Uint32Array;
  readonly edgeRows: Uint32Array;
  readonly categoryNames: readonly string[] | undefined;
  readonly itemCount: number;
  nodeIndex(id: string): number | undefined;
  item(index: number): GraphEngineColumnItem | undefined;
  page(page: number): { readonly page: number; readonly pageCount: number; readonly rows: readonly GraphEngineColumnItem[] };
}

/** Dense typed projection; only requested semantic items become objects. */
export function graphEngineColumnScene(admitted: GraphEngineColumns, hiddenTypes: readonly string[]): GraphEngineColumnScene {
  const columns = admitted.columns, count = admitted.data.nodeCount;
  const hidden = new Set(hiddenTypes), remap = new Int32Array(count).fill(-1);
  let nodes = 0;
  for (let row = 0; row < count; row++) {
    const name = columns.category === undefined ? undefined : columns.categories?.[columns.category[row]!];
    if (name === undefined || !hidden.has(name)) remap[row] = nodes++;
  }
  const nodeRows = new Uint32Array(nodes);
  for (let row = 0; row < count; row++) if (remap[row]! >= 0) nodeRows[remap[row]!] = row;
  let edges = 0;
  for (let row = 0; row < columns.source.length; row++) if (remap[columns.source[row]!]! >= 0 && remap[columns.target[row]!]! >= 0) edges++;
  const edgeRows = new Uint32Array(edges), source = new Uint32Array(edges), target = new Uint32Array(edges);
  const edgeCategories = columns.edgeCategory === undefined ? undefined : new Uint16Array(edges);
  const edgeCurvature = columns.edgeCurvature === undefined ? undefined : new Float32Array(edges);
  let next = 0;
  for (let row = 0; row < columns.source.length; row++) {
    const a = remap[columns.source[row]!]!, b = remap[columns.target[row]!]!;
    if (a < 0 || b < 0) continue;
    edgeRows[next] = row; source[next] = a; target[next] = b;
    if (edgeCategories) edgeCategories[next] = columns.edgeCategory![row]!;
    if (edgeCurvature) edgeCurvature[next] = normalizeGraphCurvature(columns.edgeCurvature![row]);
    next++;
  }
  const originalPositions = admitted.data.positions;
  const positions = originalPositions === undefined ? undefined : new Float32Array(nodes * 3);
  const sizes = columns.size === undefined ? undefined : new Float32Array(nodes);
  const categories = columns.category === undefined ? undefined : new Uint16Array(nodes);
  const labels = columns.labels === undefined ? undefined : new Array<string>(nodes);
  for (let row = 0; row < nodes; row++) {
    const original = nodeRows[row]!;
    if (positions) {
      positions[row * 3] = originalPositions![original * 3]!;
      positions[row * 3 + 1] = originalPositions![original * 3 + 1]!;
      positions[row * 3 + 2] = originalPositions![original * 3 + 2]!;
    }
    if (sizes) sizes[row] = columns.size![original]!;
    if (categories) categories[row] = columns.category![original]!;
    if (labels) labels[row] = columns.labels![original]!;
  }
  const itemCount = nodes + edges;
  const item = (index: number): GraphEngineColumnItem | undefined => {
    if (!Number.isInteger(index) || index < 0 || index >= itemCount) return undefined;
    if (index < nodes) {
      const row = nodeRows[index]!;
      return { kind: 'node', row, id: columns.ids[row]!, label: columns.labels?.[row] ?? columns.ids[row]! };
    }
    const row = edgeRows[index - nodes]!;
    return { kind: 'edge', row, source: columns.ids[columns.source[row]!]!, target: columns.ids[columns.target[row]!]! };
  };
  return {
    data: {
      nodeCount: nodes, positions, source, target, sizes, categories, labels, edgeCategories, edgeCurvature,
      spatialAppearance: { sizeUnits: 'world', nodeShapes: new Uint8Array(nodes) },
    },
    nodeRows, edgeRows, categoryNames: columns.categories, itemCount,
    nodeIndex(id) { const original = admitted.row(id); if (original === undefined) return undefined; const row = remap[original]!; return row < 0 ? undefined : row; },
    item,
    page(requested) {
      const page = largeDataPage(itemCount, requested); const rows: GraphEngineColumnItem[] = [];
      for (let index = page.start; index < page.end; index++) rows.push(item(index)!);
      return { page: page.page, pageCount: page.pageCount, rows };
    },
  };
}
