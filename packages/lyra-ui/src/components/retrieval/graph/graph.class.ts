import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { nativeSearchStyles } from '../../../internal/native-search.styles.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from './graph-node-renderer.js';
import { ENGINE_3D_PREFERENCE, ENGINE_3D_REASON_MESSAGE, ENGINE_3D_SHOWING_MESSAGE, type Engine3dPreference, type Engine3dFallbackDetail, type Engine3dMessageKey } from '../../../internal/engine-3d.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import { admitGraphEngineColumns, type GraphEngineColumns } from './graph-engine-columns.js';
import { graphWebglCamera } from './graph-webgl-engine.js';
import { normalizeSourcePage, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { srOnly } from '../../../internal/a11y.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { literalSetConverter, optionalLiteralSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { styles } from './graph.styles.js';
import { loadD3, type D3Modules } from './graph-loader.js';
import type { GraphSpatialController } from './graph-spatial-controller.js';
import { normalizeGraphCamera, spatialNodePosition } from './graph-spatial-model.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import { finiteRange, finiteInteger, finiteNumber, extent } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { graphLengthConverter, graphLinkIdentity, type LyraGraphCamera, type LyraGraphPosition, type LyraGraphView, type LyraGraphCommunity, type LyraGraphEdge, type LyraGraphNode } from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { GraphScene, type SimNode, type SimLink, HULL_PADDING, categoricalPaletteColor, sanitizeNodeColor } from './graph-scene.js';
import { GraphViewport } from './graph-viewport.js';
import { GraphCanvasSurface } from './graph-canvas-surface.js';
import { GraphSvgSurface } from './graph-svg-surface.js';
import { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphMessages, GraphSource, LyraGraphNodeLabelsMode } from './graph-host.js';
export type { GraphSource, LyraGraphPickKind, LyraGraphNodeLabelsMode } from './graph-host.js';
import { GraphActions } from './graph-actions.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphCommunity, LYRA_DEFAULT_graphCustomNodesError, LYRA_DEFAULT_graphCustomNodesUnavailable, LYRA_DEFAULT_graphDataList, LYRA_DEFAULT_graphDataListLimit, LYRA_DEFAULT_graphDiagram, LYRA_DEFAULT_graphEdgeLimit, LYRA_DEFAULT_graphExpandableItem, LYRA_DEFAULT_graphFit, LYRA_DEFAULT_graphGlowUnavailable, LYRA_DEFAULT_graphItemAnnouncement, LYRA_DEFAULT_graphLink, LYRA_DEFAULT_graphMissingLibrary, LYRA_DEFAULT_graphNode, LYRA_DEFAULT_graphNodeFocused, LYRA_DEFAULT_graphNodeLimit, LYRA_DEFAULT_graphNodesHidden, LYRA_DEFAULT_graphOrbitDown, LYRA_DEFAULT_graphOrbitLeft, LYRA_DEFAULT_graphOrbitRight, LYRA_DEFAULT_graphOrbitUp, LYRA_DEFAULT_graphSelectionCount, LYRA_DEFAULT_graphSpatialControls, LYRA_DEFAULT_graphSpatialInstructions, LYRA_DEFAULT_graphSpatialPage, LYRA_DEFAULT_graphSpatialUnavailable, LYRA_DEFAULT_graphTypedNode, LYRA_DEFAULT_graphView3d, LYRA_DEFAULT_graphViewList } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dError, LYRA_DEFAULT_engine3dLoading, LYRA_DEFAULT_engine3dShowingBuiltin, LYRA_DEFAULT_engine3dShowingList, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_graphSourceAllRecords, LYRA_DEFAULT_graphSourceBothDirections, LYRA_DEFAULT_graphSourceCoverageAggregate, LYRA_DEFAULT_graphSourceCoverageComplete, LYRA_DEFAULT_graphSourceCoverageNeighborhood, LYRA_DEFAULT_graphSourceDirection, LYRA_DEFAULT_graphSourceEdgeCount, LYRA_DEFAULT_graphSourceEdges, LYRA_DEFAULT_graphSourceIncidentEdges, LYRA_DEFAULT_graphSourceNodeCount, LYRA_DEFAULT_graphSourceNodes, LYRA_DEFAULT_graphSourceRecordMissing, LYRA_DEFAULT_graphSourceRecords, LYRA_DEFAULT_graphSourceRecordsError, LYRA_DEFAULT_graphSourceSceneError, LYRA_DEFAULT_graphSourceShownEdges, LYRA_DEFAULT_graphSourceShownNodes, LYRA_DEFAULT_graphSourceTotals, LYRA_DEFAULT_largeDataInvalid, LYRA_DEFAULT_loading, LYRA_DEFAULT_neighborDirectionIn, LYRA_DEFAULT_neighborDirectionOut, LYRA_DEFAULT_next, LYRA_DEFAULT_noData, LYRA_DEFAULT_previous, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_sentencePair, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {} from '../../overlays/skeleton/skeleton.class.js';
export type { LyraGraphNodeRenderContext, LyraGraphNodeMesh, LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from './graph-node-renderer.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type {
  LyraGraphCamera,
  LyraGraphPosition,
  LyraGraphView,
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
} from './graph-model.js';
// Source navigation registers the pager the first time it renders.
const GRAPH_CHILDREN = { pagination: () => import('../../lr-pagination.js') };
export type LyraGraphLayout = 'force' | 'layered';

const GRAPH_LAYOUT = literalSetConverter<LyraGraphLayout>(
  ['force', 'layered'],
  'force'
);
const GRAPH_VIEW = literalSetConverter<LyraGraphView>(['2d', '3d', 'list'], '2d');
export type LyraGraphRenderer = 'svg' | 'canvas';
export type LyraGraphSelectionMode = 'none' | 'single' | 'multiple';

/** See `fitTo`'s own doc. `'none'` keeps the numeric `width`/`height` as the drawing space;
 *  `'container'` measures the host's own content box instead. */
export type LyraGraphFit = 'none' | 'container';
const GRAPH_RENDERER = literalSetConverter<LyraGraphRenderer>(['svg', 'canvas'], 'svg');
const GRAPH_SELECTION_MODE = literalSetConverter<LyraGraphSelectionMode>(['none', 'single', 'multiple'], 'none');
const GRAPH_FIT = literalSetConverter<LyraGraphFit>(['none', 'container'], 'none');
const GRAPH_NODE_LABELS = optionalLiteralSetConverter<LyraGraphNodeLabelsMode>(['always', 'zoom', 'none']);

export type { LyraScoreThresholds } from '../../../internal/score-tiers.js';

/** Value equality for a controlled id-array prop (`selectedNodeIds`/`selectedEdgeIds`). A host
 *  that recomputes `.selectedNodeIds=${...}` inline on every render -- the ordinary, correct Lit
 *  pattern for a controlled prop, e.g. `<lr-knowledge-graph-explorer>`'s own
 *  `.selectedNodeIds=${this.selectedNodeId ? [this.selectedNodeId] : []}` -- hands down a fresh
 *  array reference even when the actual selection hasn't changed. Lit's default reference-based
 *  `changed.has()` can't tell that apart from a real change, so `willUpdate()` below compares
 *  values here instead of trusting `changed.has()` alone before re-announcing the selection count. */
function sameIds(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined
): boolean {
  if (a === b) return true;
  // Untyped hosts can assign any value; only two real arrays are comparable element-wise.
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((id, index) => id === b[index]);
}

export interface LyraGraphEventMap {
  'lr-node-activate': CustomEvent<{ nodeId: string; x: number; y: number; z?: number }>;
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
  'lr-node-render-error': CustomEvent<LyraGraphNodeRenderErrorDetail>;
  'lr-camera-change': CustomEvent<{ camera: LyraGraphCamera }>;
  'lr-graph-view-change': CustomEvent<{ view: LyraGraphView }>;
  'lr-edge-activate': CustomEvent<{ sourceNodeId: string; targetNodeId: string; edgeId?: string }>;
  'lr-node-enter': CustomEvent<{ nodeId: string }>;
  'lr-node-leave': CustomEvent<{ nodeId: string }>;
  /** An edge was hovered. */
  'lr-edge-enter': CustomEvent<{
    sourceNodeId: string;
    targetNodeId: string;
    edgeId?: string;
  }>;
  /** The hover from `lr-edge-enter` ended. */
  'lr-edge-leave': CustomEvent<{
    sourceNodeId: string;
    targetNodeId: string;
    edgeId?: string;
  }>;
  'lr-node-expand': CustomEvent<{ nodeId: string }>;
  'lr-selection-change': CustomEvent<
    LyraEventDetailSnapshot<{ selectedNodeIds: string[]; selectedEdgeIds: string[] }>
  >;
  /** A hull was activated by pointer or keyboard. */
  'lr-community-activate': CustomEvent<{ communityId: string }>;
  /** Frame-coalesced pan/zoom/layout signal — see the class doc's `lr-viewport-change` event entry. */
  'lr-viewport-change': CustomEvent<{ zoom: number; x: number; y: number }>;
}
/**
 * `<lr-graph>` — a force-directed node-link diagram with pan/zoom/drag.
 * Requires the optional peer deps `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection`
 * (lazy-loaded only for the default `view="2d"`).
 *
 * `view="3d"` projects real `node.position` x/y/z coordinates through an orbit camera onto a
 * canvas, with near clipping, depth-ordered links/nodes and frontmost picking. Missing positions
 * receive deterministic spherical placement. No simulation, automatic rotation or animation runs
 * in this view. `renderer`, `layout`, `seed`, `chargeStrength` and `edgeDistance` apply only to 2D.
 * Community hull painting is 2D-only; community activation remains available in `view="list"`.
 * `view="list"` provides visible paginated buttons for every node, link and community. Both views
 * work without d3. The spatial toolbar switches between 3D and list and provides camera controls.
 * Drag to orbit, Shift-drag to pan; wheel over the focused canvas to zoom. On the canvas, arrows
 * orbit, Shift-arrows pan, +/- zoom and Home fits. Horizontal keys respect inherited direction.
 * `fit()` and `focusNode()` update the spatial camera immediately, including under reduced motion.
 * Per-node/edge SVG parts are unavailable in 3D, just as in the 2D canvas renderer.
 *
 * Set `seed` for a deterministic layout: node initial positions become
 * reproducible (keyed by node id) and the settle happens synchronously
 * instead of animating, like `prefers-reduced-motion`. `seed` only takes
 * effect on the update that first populates `nodes`/`edges` (or a later
 * update that adds genuinely new node ids) — willUpdate() only reads it from
 * inside rebuildSimulation(), which itself only ever assigns x/y to nodes
 * that don't already have a settled position, so changing `seed` on an
 * already-rendered graph is a no-op; nothing re-derives already-positioned
 * nodes' x/y from the new value.
 *
 * `hiddenTypes` filters nodes/links by `LyraGraphNode.type` without discarding position state --
 * `lastPositionById` remembers every node's last settled x/y across a hide/show round-trip, so
 * toggling a type off and back on restores each node where it was instead of re-randomizing it.
 *
 * `communities` draws one translucent convex-hull blob per entry, behind links/nodes -- a hull's
 * membership is the union of its own `memberIds` and every node whose `communityId` matches its
 * `id`. A community with no currently-visible members (all its nodes hidden by `hiddenTypes`, or
 * simply empty) renders no hull.
 *
 * `layout="layered"` swaps the d3-force simulation for a deterministic layered layout (see
 * `src/internal/layered-layout.ts`) -- node drag is disabled in that mode, and `chargeStrength` is
 * a documented no-op.
 *
 * `renderer="canvas"` swaps the per-node/per-link SVG DOM for a single DPR-aware `<canvas>` --
 * every event/method/property behaves identically to `renderer="svg"` (the default), with hit-
 * testing resolved via an offscreen color-picking canvas instead of DOM event targets. The
 * documented trade-offs: no `::part(node)`/`::part(link)` styling (pixels, not elements -- theme
 * via cssprops instead), no native SVG `<title>` tooltip (replaced by `part="tooltip"`), no
 * per-item hover/press tint (hover still emits its events and shows the tooltip), and a drawn
 * focus ring instead of a CSS one. Keyboard roving/announcements are preserved through a
 * single offscreen `part="cursor-item"` button with its logical position and total count. Arrows,
 * Home and End reach every node/link/hull; the separate data list shows at most 200 entries.
 * Both renderers skip nonoperable links when moving real keyboard focus. Zero-width links retain topology but paint neither a stroke nor an arrowhead.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Source mode uses a global paged node/edge navigator beside a bounded diagram. Its complete
 * logical totals come from the provider; neighborhood/summary coverage is disclosed separately.
 * fit() frames the current scene, not the full source. Dragging changes local layout only.
 * Removing graphSource restores the current legacy arrays without modifying their getters.
 * @cssprop [--lr-graph-spatial-control-hover-bg=color-mix(in oklab, var(--_lr-spatial-fill), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Background of the hovered control.
 * @csspart source-navigator - Global node/edge query, record list and pagination.
 * @csspart source-kind - Record kind selector.
 * @csspart source-search - Search input for global records.
 * @csspart search-clear - Clears the source search.
 * @csspart source-direction - Incident edge direction selector.
 * @csspart source-action - Retry and return-to-all-records buttons.
 * @csspart source-incident - Opens the node's incident edges.
 * @csspart source-row - A mounted global record activation button.
 * @csspart source-row-active - The record holding the navigator's roving tab stop.
 * @csspart source-status - Source loading, unavailable-record, and error text.
 * @csspart source-coverage - Full-source totals and current diagram coverage.
 * @csspart custom-node-notice - Localized custom mesh availability or refusal notice.
 * @csspart glow-notice - Localized optional halo availability notice.
 * @csspart engine-notice - Localized notice naming why the 3D engine fell back and what is shown instead.
 * @csspart loading - Localized status text while the spatial view or its optional engine loads.
 * @customElement lr-graph
 * Empty/blank node, link, node-type, and community identities are omitted, and later duplicate
 * effective identities are first-wins before layout, keyed DOM, selection, focus, or events.
 * Retained identity spelling is not rewritten.
 *
 * @event lr-node-activate - Pointer or keyboard node activation with `{ nodeId, x, y }` detail;
 *   `x` and `y` are the node's current coordinates in the graph's local drawing space.
 *   Spatial/list activation returns world x/y and adds `z`; these are never screen pixels.
 * @event lr-node-render-error - A custom mesh batch was refused, with a sanitized reason and optional nodeId.
 * @event lr-engine-fallback - Renderer fell back, with `{ from, to, reason }`.
 * @event lr-camera-change - Spatial camera changed by a gesture, fit or focus, with `{ camera }`.
 *   Coalesced to one event per animation frame. Property assignments are silent.
 * @event lr-graph-view-change - User switched the spatial toolbar view, with `{ view }`.
 *   Programmatic `view` assignments are silent.
 * @event lr-edge-activate - Pointer or keyboard edge activation with
 *   `{ sourceNodeId, targetNodeId, edgeId? }` detail.
 * @event lr-node-enter - A node was hovered. `detail: { nodeId }`. Suppressed while dragging or
 *   panning. Canvas enter/leave events fire once per hit-identity transition or exit. In SVG,
 *   also toggles a `data-hovered` attribute on that node's `[part="node"]` element for
 *   pure-CSS theming (not a substitute for this event — a consumer computing its own
 *   adjacency-based highlight needs the id, which only the event carries).
 * @event lr-node-leave - The hover from `lr-node-enter` ended. `detail: { nodeId }`.
 * @event lr-edge-enter - An edge was hovered. `detail: { sourceNodeId, targetNodeId, edgeId? }`.
 *   Same suppression/`data-hovered` behavior as `lr-node-enter`.
 * @event lr-edge-leave - The hover from `lr-edge-enter` ended. `detail: { sourceNodeId,
 *   targetNodeId, edgeId? }`.
 * @event lr-node-expand - A node was double-activated (native `dblclick`, or two Enter/Space
 *   activations of the same focused node within 500ms). `detail: { nodeId }`. Fires for any node
 *   regardless of `LyraGraphNode.expandable` -- that flag only controls the visual "+" affordance and
 *   spoken "expandable" suffix.
 * @event lr-selection-change - `detail: { selectedNodeIds, selectedEdgeIds }`. Fires when `selectionMode` is not
 *   `'none'` and the user activates/clears a node or edge. The component never assigns
 *   `selectedNodeIds`/`selectedEdgeIds` itself -- controlled, mirroring `lr-heatmap.selectedCell`.
 * @event lr-community-activate - A hull was activated by pointer or keyboard.
 *   `detail: { communityId }`.
 * @event lr-viewport-change - `detail: { zoom, x, y }` (as on `lr-flow-canvas`), the live d3-zoom
 *   camera transform. Fires at
 *   most once per animation frame regardless of how many pan/zoom/simulation-tick updates land
 *   within it, coalescing every source that can move a rendered node's screen position -- a user
 *   pan/zoom gesture, `focusNode()`/`fit()`'s camera tween, and every d3-force simulation tick
 *   (dragging a node, or the initial settle). A consumer anchoring its own UI (e.g. a details
 *   popover) to a node's `getBoundingClientRect()` can re-read it from this event instead of
 *   polling on a `requestAnimationFrame` loop of its own.
 * @csspart base - The graph wrapper.
 * @csspart svg - The graph SVG.
 * @csspart node - A graph node.
 * @csspart link - A graph link.
 * @csspart arrowhead - The marker used by directed graph links.
 * @csspart label - A node label (`renderer="svg"` only; not rendered at all when `nodeLabels` is
 *   `'none'`).
 * @csspart link-label - A drawn edge label (only rendered when `withEdgeLabels` is set).
 * @csspart expand-indicator - The "+" badge rendered on a node with `expandable: true`.
 * @csspart focus-halo - The persistent ring tracking `focusNodeId`'s node.
 * @csspart hull - A community hull (behind links/nodes; role="button").
 * @csspart community-label - A hull's label text.
 * @csspart live-region - The aria-hidden shadow mirror of the current graph item announcement;
 *   assistive-technology announcements use a shared light-DOM sink.
 * @csspart data-list - A visually hidden graph data list; shows at most 200 items.
 * @csspart empty - The empty-state message, shown when `nodes` is empty.
 * @csspart limit - Localized source/retained notice when the public node or link snapshot truncates.
 * @csspart error - Static visible error shown instead of the graph when the optional `d3` peer
 *   dependency is not installed; its transition is announced through a shared light-DOM alert.
 * @csspart spatial-toolbar - View switch and spatial camera controls.
 * @csspart spatial-control - A view, camera or pagination button.
 * @csspart spatial-canvas - Perspective drawing surface in view="3d".
 * @csspart spatial-instructions - Visible keyboard and pointer camera instructions.
 * @csspart spatial-list - Scrollable visible data list in view="list" or when canvas is unavailable.
 * @csspart spatial-list-item - A graph item activation button in the visible list.
 * @csspart spatial-page-count - Visible page and item count.
 * @csspart spatial-pagination - Previous and next list page controls.
 * @csspart canvas - The single canvas surface (`renderer="canvas"` only).
 * @csspart tooltip - The hover tooltip (`renderer="canvas"` only; the SVG `<title>` replacement).
 * @csspart cursor-items - The semantic list containing the active virtual cursor (`renderer="canvas"` only).
 * @csspart cursor-item - An offscreen keyboard-roving item (`renderer="canvas"`'s a11y virtual cursor).
 * @cssprop [--lr-canvas-reserved-height=var(--lr-size-24rem)] - Default host block size, shared
 *   with the pre-upgrade reservation stylesheet. Below this in the fallback chain, the normalized
 *   `height` property sizes the host too (a private custom property, not itself settable) --
 *   setting this always overrides `height`, and an explicit outer `block-size` still wins over
 *   both.
 * @cssprop [--lr-graph-node-fill=var(--lr-color-brand)] - Default node fill, overridden per-node by
 *   `LyraGraphNode.color`.
 * @cssprop [--lr-graph-edge-color=var(--lr-color-border)] - Default edge stroke, overridden per-edge
 *   by an edge's own `color`.
 * @cssprop [--lr-graph-cat-1=var(--lr-theme-graph-cat-1,#8250df)] - First categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-2=var(--lr-theme-graph-cat-2,#bf3989)] - Second categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-3=var(--lr-theme-graph-cat-3,#0a7d91)] - Third categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-4=var(--lr-theme-graph-cat-4,#57606a)] - Fourth categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-5=var(--lr-theme-graph-cat-5,#b083f5)] - Fifth categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-6=var(--lr-theme-graph-cat-6,#f470b8)] - Sixth categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-7=var(--lr-theme-graph-cat-7,#52d6e8)] - Seventh categorical fallback color for typed nodes.
 * @cssprop [--lr-graph-cat-8=var(--lr-theme-graph-cat-8,#c9d1d9)] - Eighth categorical fallback color for typed nodes; the palette wraps
 *   for later `nodeTypes` entries.
 * @cssprop [--lr-graph-edge-label-halo=var(--lr-color-surface)] - Legibility halo (`stroke`)
 *   behind a drawn edge label, painted under the fill via `paint-order: stroke`.
 * @cssprop [--lr-graph-focus-halo-color=var(--lr-color-brand)] - `focus-halo` stroke color.
 * @cssprop [--lr-graph-selected-color=var(--lr-color-success)] - Selected node/link stroke.
 * @cssprop [--lr-graph-dimmed-opacity=0.35] - Opacity applied to a node/link when
 *   `dimmedNodeIds`/`dimmedEdgeIds` includes its id (both SVG and canvas renderers). Visible by
 *   default -- a consumer controlling `dimmedNodeIds`/`dimmedEdgeIds` (e.g.
 *   `lr-knowledge-graph-explorer`) sees the dimming take effect with no extra host styling.
 * @cssprop [--lr-graph-hull-fill=var(--lr-color-brand)] - Hull fill/stroke color.
 * @cssprop [--lr-graph-hull-opacity=0.12] - Hull element opacity (composites fill+stroke as one
 *   group, avoiding a double-opacity seam at the fill/stroke boundary). Applies to both SVG and
 *   canvas renderers.
 * @status stable
 * @since 4.0.0
 */
export class LyraGraph extends LyraElement<LyraGraphEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    engine3dContextLost: LYRA_DEFAULT_engine3dContextLost,
    engine3dError: LYRA_DEFAULT_engine3dError,
    engine3dLoading: LYRA_DEFAULT_engine3dLoading,
    engine3dShowingBuiltin: LYRA_DEFAULT_engine3dShowingBuiltin,
    engine3dShowingList: LYRA_DEFAULT_engine3dShowingList,
    engine3dSoftwareRendering: LYRA_DEFAULT_engine3dSoftwareRendering,
    engine3dUnavailable: LYRA_DEFAULT_engine3dUnavailable,
    engine3dUnsupported: LYRA_DEFAULT_engine3dUnsupported,
    graphCommunity: LYRA_DEFAULT_graphCommunity,
    graphCustomNodesError: LYRA_DEFAULT_graphCustomNodesError,
    graphCustomNodesUnavailable: LYRA_DEFAULT_graphCustomNodesUnavailable,
    graphDataList: LYRA_DEFAULT_graphDataList,
    graphDataListLimit: LYRA_DEFAULT_graphDataListLimit,
    graphDiagram: LYRA_DEFAULT_graphDiagram,
    graphEdgeLimit: LYRA_DEFAULT_graphEdgeLimit,
    graphExpandableItem: LYRA_DEFAULT_graphExpandableItem,
    graphFit: LYRA_DEFAULT_graphFit,
    graphGlowUnavailable: LYRA_DEFAULT_graphGlowUnavailable,
    graphItemAnnouncement: LYRA_DEFAULT_graphItemAnnouncement,
    graphLink: LYRA_DEFAULT_graphLink,
    graphMissingLibrary: LYRA_DEFAULT_graphMissingLibrary,
    graphNode: LYRA_DEFAULT_graphNode,
    graphNodeFocused: LYRA_DEFAULT_graphNodeFocused,
    graphNodeLimit: LYRA_DEFAULT_graphNodeLimit,
    graphNodesHidden: LYRA_DEFAULT_graphNodesHidden,
    graphOrbitDown: LYRA_DEFAULT_graphOrbitDown,
    graphOrbitLeft: LYRA_DEFAULT_graphOrbitLeft,
    graphOrbitRight: LYRA_DEFAULT_graphOrbitRight,
    graphOrbitUp: LYRA_DEFAULT_graphOrbitUp,
    graphSelectionCount: LYRA_DEFAULT_graphSelectionCount,
    graphSourceAllRecords: LYRA_DEFAULT_graphSourceAllRecords,
    graphSourceBothDirections: LYRA_DEFAULT_graphSourceBothDirections,
    graphSourceCoverageAggregate: LYRA_DEFAULT_graphSourceCoverageAggregate,
    graphSourceCoverageComplete: LYRA_DEFAULT_graphSourceCoverageComplete,
    graphSourceCoverageNeighborhood: LYRA_DEFAULT_graphSourceCoverageNeighborhood,
    graphSourceDirection: LYRA_DEFAULT_graphSourceDirection,
    graphSourceEdgeCount: LYRA_DEFAULT_graphSourceEdgeCount,
    graphSourceEdges: LYRA_DEFAULT_graphSourceEdges,
    graphSourceIncidentEdges: LYRA_DEFAULT_graphSourceIncidentEdges,
    graphSourceNodeCount: LYRA_DEFAULT_graphSourceNodeCount,
    graphSourceNodes: LYRA_DEFAULT_graphSourceNodes,
    graphSourceRecordMissing: LYRA_DEFAULT_graphSourceRecordMissing,
    graphSourceRecords: LYRA_DEFAULT_graphSourceRecords,
    graphSourceRecordsError: LYRA_DEFAULT_graphSourceRecordsError,
    graphSourceSceneError: LYRA_DEFAULT_graphSourceSceneError,
    graphSourceShownEdges: LYRA_DEFAULT_graphSourceShownEdges,
    graphSourceShownNodes: LYRA_DEFAULT_graphSourceShownNodes,
    graphSourceTotals: LYRA_DEFAULT_graphSourceTotals,
    graphSpatialControls: LYRA_DEFAULT_graphSpatialControls,
    graphSpatialInstructions: LYRA_DEFAULT_graphSpatialInstructions,
    graphSpatialPage: LYRA_DEFAULT_graphSpatialPage,
    graphSpatialUnavailable: LYRA_DEFAULT_graphSpatialUnavailable,
    graphTypedNode: LYRA_DEFAULT_graphTypedNode,
    graphView3d: LYRA_DEFAULT_graphView3d,
    graphViewList: LYRA_DEFAULT_graphViewList,
    largeDataInvalid: LYRA_DEFAULT_largeDataInvalid,
    loading: LYRA_DEFAULT_loading,
    neighborDirectionIn: LYRA_DEFAULT_neighborDirectionIn,
    neighborDirectionOut: LYRA_DEFAULT_neighborDirectionOut,
    next: LYRA_DEFAULT_next,
    noData: LYRA_DEFAULT_noData,
    previous: LYRA_DEFAULT_previous,
    retry: LYRA_DEFAULT_retry,
    search: LYRA_DEFAULT_search,
    sentencePair: LYRA_DEFAULT_sentencePair,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly identityCollectionObjectProperties = Object.freeze(['graphSource']);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'nodes',
    'edges',
    'nodeTypes',
    'hiddenTypes',
    'communities',
    'selectedNodeIds',
    'selectedEdgeIds',
    'dimmedNodeIds',
    'dimmedEdgeIds',
  ]);

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role'])];
  }

  static override styles = [
    LyraElement.styles,
    specialistTokens,
    nativeSearchStyles,
    styles,
    srOnly,
  ];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-change',
  ]);

  private _graphSource?: GraphSource;
  // oxlint-disable-next-line no-unused-private-class-members -- read by name through changed.has('sourceModelVersion').
  @state() private sourceModelVersion = 0;

  private readonly messages: GraphMessages = {
    localize: this.localize.bind(this),
    emit: this.emit.bind(this),
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
  };
  // @renderController GraphSourceNavigator
  private readonly catalog = new GraphSourceNavigator(this, this.messages, {
    page: size => normalizeSourcePage(this.sourcePage, size),
    pageSize: () => normalizeSourcePageSize(this.sourcePageSize),
    modelChanged: () => { this.sourceModelVersion++; },
    clearPositions: () => this.scene.lastPositionById.clear(),
    stopLayout: () => { this.viewport.cancelCameraTween(); this.scene.simulation?.stop(); },
    focusSceneNode: (id, options, current) => this.#focusSceneNode(id, options, current),
    isSelected: (kind, id) => this.scene.isSelected(kind, id),
    emitSelectionIntent: (kind, id, toggle) => this.actions.emitSelectionIntent(kind, id, toggle),
  });
  private readonly viewport = new GraphViewport(this, this.messages, {
    minZoom: () => finiteRange(this.minZoom, 0.1, 0.001, 1000),
    maxZoom: () => finiteRange(this.maxZoom, 8, 0.001, 1000),
    loading: () => this.loading,
    containerSize: () => this.containerSize,
    resize: (width, height) => { this.containerSize = { width, height }; },
    canvasElement: () => this.canvasEl,
    markCanvasDirty: () => this.canvasSurface.markCanvasDirty(),
  });
  // @renderController GraphScene
  private readonly scene = new GraphScene(this, this.viewport, this.catalog, this.messages, {
    seed: () => this.seed == null ? undefined : finiteInteger(this.seed, 0),
    chargeStrength: () => finiteNumber(this.chargeStrength, -300),
    linkDistance: () => finiteRange(this.edgeDistance, 100, 0),
    edgeLabelMinZoom: () => finiteRange(this.edgeLabelMinZoom, 0.6, 0.001, 1000),
    nodes: () => this.simNodes,
    links: () => this.simLinks,
    setNodes: nodes => { this.simNodes = nodes; },
    setLinks: links => { this.simLinks = links; },
    activeItem: () => this.activeGraphItem,
    announce: text => { this.graphLiveText = text; },
    ensureLayered: () => this.#ensureLayered(),
    layeredEngine: () => this.#layeredEngine,
    onTick: () => this.onTick(),
  });
  private readonly actions = new GraphActions(this, this.viewport, this.scene, this.catalog, this.messages, {
    columnsInvalid: () => this.#engineColumnsInvalid,
    activeItem: () => this.activeGraphItem,
    activateItem: index => {
      this.activeGraphItem = index;
      this.graphLiveText = this.scene.graphItemAnnouncement(index);
    },
    scheduleCanvasDraw: () => this.canvasSurface.scheduleCanvasDraw(),
  });
  private readonly canvasSurface = new GraphCanvasSurface(this, this.viewport, this.scene, this.actions, this.messages, () => this.canvasEl);
  // @renderController GraphSvgSurface
  private readonly svgSurface = new GraphSvgSurface(this, this.viewport, this.scene, this.actions, this.messages);

  /** Full host-owned graph. Node keys are node:<id>; edge keys are edge:<id> with explicit edge IDs.
   * Takes precedence over nodes/edges; undefined restores legacy arrays. Reassign even the same
   * source or call requestUpdate() to refresh. Records are paged globally; diagrams retain at
   * most 500 nodes and 1,000 edges, with up to 32 reserved active/focused keys. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get graphSource(): GraphSource | undefined { return this._graphSource; }
  set graphSource(value: GraphSource | undefined) {
    const previous = this._graphSource;
    this.catalog.sourceRestoreFocus = null;
    this._graphSource = value; this.catalog.sourceEpoch++; this.catalog.sourceNavigation++;
    this.requestUpdate('graphSource', previous);
  }
  /** Zero-based global records page. Applies only with graphSource. */
  @property({ converter: blankNumberConverter(0), attribute: 'source-page' }) sourcePage = 0;
  /** Records per source page, normalized to 1..500. Changing size resets sourcePage to zero. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' }) sourcePageSize = 100;
  /** Exact total for the active node/edge query, or null before a successful current response. */
  get sourceTotal(): number | null { return this.catalog.sourceTotal; }

  #paintGraph(): void { this.requestUpdate('sourcePaint', null); }

  /** Reveal and focus a canonical node:<id> or edge:<id> row in the global navigator. Clears
   * query filters, uses provider locate, and never selects or activates the record. */
  async revealSourceKey(key: string): Promise<boolean> { return this.catalog.revealSourceRecord(key, true); }

  /** Readonly nodes in the controlled graph model. Node ids provide stable render and interaction identity. */
  @property({ attribute: false }) nodes: readonly LyraGraphNode[] = [];
  /** Directed or undirected connections between node ids in `nodes`. */
  @property({ attribute: false }) edges: readonly LyraGraphEdge[] = [];
  /** Declares each `LyraGraphNode.type` value's legend label, fill color, and shape. A typed node with
   *  no matching entry here renders as untyped (default circle, token fill) but still participates
   *  in `hiddenTypes` filtering by its raw `type` string. */
  @property({ attribute: false }) nodeTypes: readonly LyraNodeTypeStyle[] = [];
  /** Hides every node whose raw `type` value is listed here (no matching `nodeTypes` entry
   *  required), plus every link incident to a hidden node -- removed from the render, the
   *  simulation input, the keyboard roving ring, the sr-only data list, and the accessible
   *  diagram counts, as if absent. Positions round-trip via `lastPositionById`: toggling a type
   *  off and back on restores each node where it was. */
  @property({ attribute: false }) hiddenTypes: readonly string[] = [];
  /** Renders one translucent hull per entry, behind links/nodes. Membership is the union of
   *  `memberIds` and every node whose `communityId` matches this entry's `id`. */
  @property({ attribute: false }) communities: readonly LyraGraphCommunity[] =
    [];
  /** Synchronous trusted callback for bounded 3D WebGL node meshes. Assign a new function to
   * refresh closure state. Null/undefined restores ordinary nodes; never used by source, 2D or list views. */
  @property({ attribute: false }) nodeRenderer: LyraGraphNodeRenderer | null | undefined = undefined;
  /** Opt-in static WebGL glow. Adds offscreen rendering cost; labels and picking are unchanged. */
  @property({ type: Boolean, reflect: true }) glow = false;
  private _engine: Engine3dPreference = 'builtin';
  /** Optional 3D renderer preference. The default never downloads the companion. Failures use
   * the builtin spatial renderer, then the paginated list. Has no effect in the 2D view.
   * Re-assigning the current value retries a failed spatial renderer; it never refreshes data.
   * @default 'builtin' */
  @property({ converter: ENGINE_3D_PREFERENCE })
  get engine(): Engine3dPreference { return this._engine; }
  set engine(value: Engine3dPreference) {
    const old = this._engine; this._engine = ENGINE_3D_PREFERENCE.normalize(value);
    if (old !== this._engine) { this.requestUpdate('engine', old); return; }
    // Use a keyed repaint. A bare requestUpdate would re-query graphSource.
    if (this.isConnected && this.view !== '2d') this.spatial?.retryEngine();
  }
  private _graphColumns?: LyraGraphColumns;
  #engineColumns?: GraphEngineColumns;
  #engineColumnsInvalid = false;
  /** Immutable typed columns for 3D/list views, up to 200,000 nodes and 1,000,000 links.
   * Takes precedence over local nodes/edges; graphSource remains authoritative. Assign a new
   * object after changes. The builtin fallback lists all rows in pages of 200 without truncation.
   * Columns require view="3d" or view="list"; 2D reports invalid data instead of showing stale arrays.
   * Coordinates are limited to ±10,000,000 graph units. Visual column labels are bounded by the
   * companion; the paginated list retains full text. Column edge IDs are `column-edge-${row}`. */
  @property({ attribute: false })
  get graphColumns(): LyraGraphColumns | undefined { return this._graphColumns; }
  set graphColumns(value: LyraGraphColumns | undefined) {
    const old = this._graphColumns; if (old === value) return;
    this._graphColumns = value; this.#engineColumns = undefined; this.#engineColumnsInvalid = false;
    if (value !== undefined) { const result = admitGraphEngineColumns(value); if (result.ok) this.#engineColumns = result.value; else this.#engineColumnsInvalid = true; }
    this.requestUpdate('graphColumns', old);
  }
  /** Columns that cannot render here (invalid, or in the 2D view) show the error part instead. */
  get #graphColumnsBlocked(): boolean {
    return !this.catalog.sourceMode && this.graphColumns !== undefined && (this.#engineColumnsInvalid || this.view === '2d');
  }
  #graphColumnsAnnounced?: LyraGraphColumns;
  /**
   * Announce a newly blocked columns value once after rendering its error, regardless of which
   * input blocked it.
   */
  #announceBlockedColumns(): void {
    const value = this.graphColumns;
    if (!this.#graphColumnsBlocked) { this.#graphColumnsAnnounced = undefined; return; }
    if (this.#graphColumnsAnnounced === value) return;
    this.#graphColumnsAnnounced = value;
    this.scheduleAfterUpdate(() => {
      if (this.isConnected && this.graphColumns === value && this.#graphColumnsBlocked)
        this.announcements.announceAssertive(this.localize('largeDataInvalid'));
    }, 'graph-columns-error');
  }
  private _view: LyraGraphView = '2d';
  /** Default '2d' preserves existing SVG/canvas layouts. '3d' uses perspective and true x/y/z
   * positions; 'list' provides visible paginated activation. The latter two need no optional peer.
   * @default '2d' */
  @property({ converter: GRAPH_VIEW })
  get view(): LyraGraphView { return this._view; }
  set view(value: LyraGraphView) {
    const next = GRAPH_VIEW.normalize(value), old = this._view;
    if (next === old) return;
    this._view = next;
    this.requestUpdate('view', old);
  }
  private _camera?: LyraGraphCamera;
  #builtinCamera?: LyraGraphCamera;
  /** Optional spatial camera input, defensively copied. Angles are radians; distance and target
   * use graph units. Gestures update internal state and emit lr-camera-change, not this input.
   * Omission fits the initial spatial scene. Invalid numeric fields use a safe default.
   * WebGL camera distance has an independent range up to Float32 maximum / 8; camera targets
   * remain within ±10,000,000 graph units. The builtin renderer retains its existing limits. */
  @property({ attribute: false })
  get camera(): LyraGraphCamera | undefined { return this.engine === 'webgl' ? this._camera : this.#builtinCamera; }
  set camera(value: LyraGraphCamera | undefined) {
    const old = this._camera;
    this._camera = value == null ? undefined : graphWebglCamera(value, {
      yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 },
    });
    this.#builtinCamera = value == null ? undefined : normalizeGraphCamera(value, { yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } });
    this.requestUpdate('camera', old);
  }
  private _layout: LyraGraphLayout = 'force';

  /** `'force'` (default) runs the existing d3-force simulation, untouched. `'layered'` computes a
   *  deterministic Sugiyama-lite layout (`src/internal/layered-layout.ts`, a shared,
   *  dependency-free util suitable for any future layered-diagram consumer) instead -- no settle
   *  animation, node drag disabled (dragging would fight a computed layout), `chargeStrength` a
   *  documented no-op, `edgeDistance` retunes the layer gap. Switching at runtime repositions
   *  without a tween.
   * @default 'force' */
  @property({ converter: GRAPH_LAYOUT })
  get layout(): LyraGraphLayout {
    return this._layout;
  }
  set layout(next: LyraGraphLayout) {
    const normalized = GRAPH_LAYOUT.normalize(next);
    const old = this._layout;
    if (old === normalized) return;
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }
  /** `'svg'` (default, unchanged) renders the existing per-node/per-link DOM. `'canvas'` swaps to
   *  a single `<canvas part="canvas">` -- the scale path (an honest ceiling for `'svg'`: dozens to
   *  low hundreds of nodes; `'canvas'` targets roughly 5,000 nodes / 10,000 links). Feature-reduced
   *  by design: no `::part(node)`/`::part(link)` styling (pixels, not elements -- theme via
   *  cssprops), no SVG `<title>`, a drawn focus ring instead of a CSS one. All events/methods/
   *  props otherwise behave identically across renderers. Runtime changes tear down and rebuild
   *  the surface; positions survive via `prevById`/`lastPositionById`. A removed or unsupported
   *  value resolves to `'svg'`.
   * @default 'svg' */
  @property({ converter: GRAPH_RENDERER })
  get renderer(): LyraGraphRenderer { return this._renderer; }
  set renderer(value: LyraGraphRenderer) {
    const next = GRAPH_RENDERER.normalize(value), old = this._renderer;
    if (next === old) return;
    this._renderer = next;
    this.requestUpdate('renderer', old);
  }
  private _renderer: LyraGraphRenderer = 'svg';
  /** Where the drawing space comes from. `'none'` (the default) uses the numeric `width`/`height`
   *  below, unchanged. `'container'` measures the host's own content box -- through the same
   *  `ResizeObserver` the canvas renderer already owns -- and feeds that measurement to the SVG
   *  `viewBox`, the layout's centering force, `focusNode()`/`fit()`'s camera math and the loading
   *  skeleton, so the drawing always matches the box it is rendered into and no host-side observer
   *  is needed. A resize re-centers the running layout in place (`forceCenter` plus a low-alpha
   *  restart); it never rebuilds the simulation, so settled positions survive. While
   *  `'container'` is in effect the measured box wins over `width`/`height`, which stay the
   *  explicit override path under the `'none'` default. This does not change how the host itself
   *  is sized -- an outer `block-size`, `--lr-canvas-reserved-height` and `height` still do that,
   *  and `'container'` simply follows whichever of them won. Falls back to `width`/`height` when
   *  the box is unmeasurable (detached, `display: none`, or a realm with no `ResizeObserver`).
   *  A removed or unsupported value resolves to `'none'`.
   * @default 'none' */
  @property({ attribute: 'fit-to', converter: GRAPH_FIT })
  get fitTo(): LyraGraphFit { return this._fitTo; }
  set fitTo(value: LyraGraphFit) {
    const next = GRAPH_FIT.normalize(value), old = this._fitTo;
    if (next === old) return;
    this._fitTo = next;
    this.requestUpdate('fitTo', old);
  }
  private _fitTo: LyraGraphFit = 'none';
  /** Requested graph viewport width: a number of CSS pixels, or a CSS length in `px`, `rem`, `em`,
   *  `vw` or `vh` resolved to pixels when the drawing space is laid out (`rem` against the root
   *  font size, `em` against this element's own) and again after a reparent, an adoption or a theme
   *  change. Any other value uses the 800px default. Ignored
   *  while `fitTo === 'container'`. */
  @property({ converter: graphLengthConverter }) width: number | string = 800;
  /** Requested graph viewport height, in the same forms as `width` (any other value uses the 600px
   *  default). Also sizes the rendered host itself (see `--lr-canvas-reserved-height`'s doc)
   *  whenever neither that nor an explicit outer `block-size` overrides it. Only the drawing space
   *  is ignored while `fitTo === 'container'`; the host sizing above still applies. */
  @property({ converter: graphLengthConverter }) height: number | string = 600;
  /** Many-body force strength used by the force layout. Negative values repel nodes. */
  @property({ converter: blankNumberConverter(-300), attribute: 'charge-strength' }) chargeStrength =
    -300;
  /** Preferred edge length for force layout and layer separation for layered layout. */
  @property({ converter: blankNumberConverter(100), attribute: 'edge-distance' }) edgeDistance = 100;
  /** Minimum camera scale accepted by zoom interactions; updates live in both renderers. */
  @property({ converter: blankNumberConverter(0.1), attribute: 'min-zoom' }) minZoom = 0.1;
  /** Maximum camera scale accepted by zoom interactions; updates live in both renderers. */
  @property({ converter: blankNumberConverter(8), attribute: 'max-zoom' }) maxZoom = 8;
  /** Accessible graph name. A host aria-label takes precedence, including an empty string. */
  @property() label: string | null = null;
  /** Compatibility name used when label is absent. A host aria-label names the graph host. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** When set, seeds each node's initial x/y deterministically (keyed by
   *  node id, not array index) instead of forceSimulation()'s own random
   *  start, and settles the simulation synchronously — see rebuildSimulation().
   *  Only takes effect on the update that first assigns a given node id an
   *  x/y (i.e. supplied at/before `nodes`/`edges` first populate, or when a
   *  later update introduces new node ids) — changing `seed` afterwards does
   *  not retroactively reposition already-settled nodes; there is currently
   *  no way to make an already-rendered graph reproducible after the fact. */
  @property({ converter: blankNumberConverter(undefined) }) seed?: number;
  /** Draws each resolved (non-dangling) edge's `label` as visible text at the segment
   *  midpoint. Off by default — `LyraGraphEdge.label` stays spoken/tooltip-only unless this is set. */
  @property({ type: Boolean, attribute: 'with-edge-labels' }) withEdgeLabels =
    false;
  /** Below this zoom scale, every drawn edge label is hidden (a `data-edge-labels-hidden`
   *  attribute toggled on the zoomed `<g>`, no Lit re-render). Ignored when `withEdgeLabels` is
   *  false. */
  @property({ converter: blankNumberConverter(0.6), attribute: 'edge-label-min-zoom' })
  edgeLabelMinZoom = 0.6;
  /** Node-label visibility. `'always'` draws every node's label unconditionally; `'zoom'` hides
   *  them below `NODE_LABEL_MIN_ZOOM` (a `data-node-labels-hidden` attribute toggled on the zoomed
   *  `<g>`, mirroring `withEdgeLabels`/`edgeLabelMinZoom`'s own zoom-gate mechanism, no Lit
   *  re-render); `'none'` never renders them. Unset (the default) preserves each renderer's
   *  pre-existing behavior exactly -- `'always'` for `renderer="svg"`, `'zoom'` for
   *  `renderer="canvas"` -- so this stays a purely additive opt-in. A removed or unsupported value
   *  is unset. */
  @property({ attribute: 'node-labels', converter: GRAPH_NODE_LABELS })
  get nodeLabels(): LyraGraphNodeLabelsMode | undefined { return this._nodeLabels; }
  set nodeLabels(value: LyraGraphNodeLabelsMode | undefined) {
    const next = GRAPH_NODE_LABELS.normalize(value), old = this._nodeLabels;
    if (next === old) return;
    this._nodeLabels = next;
    this.requestUpdate('nodeLabels', old);
  }
  private _nodeLabels?: LyraGraphNodeLabelsMode;
  /** Declaratively centers the camera on this node id once, the first time it resolves (on mount
   *  or when the id first appears in `nodes`) -- does not re-center on later mutations, so it
   *  can't fight a user's panning on a streaming graph. Renders a persistent halo
   *  (`part="focus-halo"`) around the node while set. See `focusNode()` for the imperative twin. */
  @property({ attribute: 'focus-node-id' }) focusNodeId: string | null = null;
  /** `'none'` (default): no selection gestures or `lr-selection-change`; a controlled selection still
   *  paints `data-selected` and reads as `aria-current`. In `'single'`, activating the selected item
   *  clears it, except as the second press of the expand gesture. Controlled, like
   *  `lr-heatmap.selectedCell`: the component only emits intent; the host assigns the ids back.
   *  A removed or unsupported value resolves to `'none'`.
   * @default 'none' */
  @property({ attribute: 'selection-mode', converter: GRAPH_SELECTION_MODE })
  get selectionMode(): LyraGraphSelectionMode { return this._selectionMode; }
  set selectionMode(value: LyraGraphSelectionMode) {
    const next = GRAPH_SELECTION_MODE.normalize(value), old = this._selectionMode;
    if (next === old) return;
    this._selectionMode = next;
    this.requestUpdate('selectionMode', old);
  }
  private _selectionMode: LyraGraphSelectionMode = 'none';
  /** Controlled ids of selected nodes. Selection gestures emit intent without mutating this array. */
  @property({ attribute: false }) selectedNodeIds: readonly string[] = [];
  /** Controlled ids of selected edges, using each edge's stable effective key. */
  @property({ attribute: false }) selectedEdgeIds: readonly string[] = [];
  /** Node ids to render dimmed (`data-dimmed` on the matching `[part="node"]`, themeable via
   *  `--lr-graph-dimmed-opacity`). Controlled, mirroring `selectedNodeIds`/`selectedEdgeIds`: the
   *  component never assigns this itself, only renders it -- a host typically computes it from a
   *  `lr-node-enter`/`lr-edge-enter` hover (the complement of the hovered id's neighbor set,
   *  computed from the host's own `edges` array) and assigns the result back. Empty (the default)
   *  renders every node at full opacity, unchanged from today. */
  @property({ attribute: false }) dimmedNodeIds: readonly string[] = [];
  /** Same contract as `dimmedNodeIds`, for edges. An edge's dimming key is the same `linkKey()`
   *  value (`LyraGraphEdge.id`, else `` `${source}->${target}` ``) `selectedEdgeIds` already uses. */
  @property({ attribute: false }) dimmedEdgeIds: readonly string[] = [];

  /** True until the lazy-loaded d3 peer dependencies have settled (success or failure). */
  @state() private loading = true;

  /** An unavailable d3 peer shows an error and triggers a document-level announcement. */
  @state() private loadFailed = false;

  // Tests can substitute the loader before connection.
  private loadLibrary: () => Promise<D3Modules | null> = loadD3;
  #libraryLoad?: Promise<void>;

  // Ignore imports from a previous connection.
  #loadGeneration = 0;

  /**
   * Whole CSS pixels for the SVG viewBox. Clear on leaving container mode so re-entry measures
   * afresh.
   */
  @state() private containerSize: { width: number; height: number } | null =
    null;
  @state() private simNodes: SimNode[] = [];
  @state() private simLinks: SimLink[] = [];
  /** One roving tab stop across all nodes and links; nodes are the initial entry order. */
  @state() private activeGraphItem = 0;
  @state() private graphLiveText = '';
  /** The shadow live text remains an inspection mirror of document-level announcements. */
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  /** Suppress the default item and initial hidden-node count until the first successful render. */
  #graphAnnouncementsReady = false;
  /** Restore the surviving item's flat index, or the renderer base if empty. */
  private pendingGraphItemFocus: number | 'base' | undefined;
  /** Never announce the initial selection as a live change. */
  private isMounting = true;
  /**
   * A named host owns the graph role. Preserve authored roles when toggling the default group
   * role.
   */
  #authorRole: string | null = null;
  #syncingGraphHostRole = false;
  /** Reactive graph inputs consumed by Lit while detached need one connected pass to reach d3. */
  #detachedGraphChanges = new Map<PropertyKey, unknown>();
  #repairGraphItemFocus?: number;
  /** Declarative focus applies once per value, until that value is cleared. */
  private lastAppliedFocusNodeId: string | null = null;
  @query('[part="canvas"]') private canvasEl?: HTMLCanvasElement;
  #intersectionObserver?: IntersectionObserver;
  private reducedMotion = false;

  // @renderController GraphSpatialController
  private spatial?: GraphSpatialController;
  #spatialLoad?: Promise<void>;
  #spatialGeneration = 0;
  #layeredEngine?: typeof layeredLayout;
  #layeredLoad?: Promise<void>;
  #layeredGeneration = 0;
  private optionalLoadFailure?: 'spatial' | 'layered';
  #d3LoadFailed = false;

  private loadSpatialController() { return import('./graph-spatial-controller.js'); }
  private loadLayeredLayout() { return import('../../../internal/layered-layout.js'); }

  private ensureSpatial(): Promise<void> {
    if (this.spatial || !this.isConnected || this.view === '2d' || this.catalog.sourceList) return Promise.resolve();
    if (this.#spatialLoad) return this.#spatialLoad;
    const generation = ++this.#spatialGeneration;
    const pending = this.loadSpatialController().then(({ GraphSpatialController }) => {
      if (generation !== this.#spatialGeneration || !this.isConnected || this.view === '2d' || this.catalog.sourceList) return;
      this.spatial = this.createSpatial(GraphSpatialController);
      this.optionalLoadFailure = undefined;
      this.loadFailed = false;
      this.#paintGraph();
    }, () => {
      if (generation === this.#spatialGeneration && this.isConnected && this.view !== '2d') {
        this.optionalLoadFailure = 'spatial';
        this.loadFailed = true;
        this.announcements.announceAssertive(this.localize('graphSpatialUnavailable'));
        this.#paintGraph();
      }
    }).finally(() => { if (this.#spatialLoad === pending) this.#spatialLoad = undefined; });
    this.#spatialLoad = pending;
    return pending;
  }

  #ensureLayered(): Promise<void> {
    if (this.#layeredEngine || !this.isConnected || this.view !== '2d' || this.layout !== 'layered') return Promise.resolve();
    if (this.#layeredLoad) return this.#layeredLoad;
    const generation = ++this.#layeredGeneration;
    this.loading = true;
    const pending = this.loadLayeredLayout().then(({ layeredLayout }) => {
      if (generation !== this.#layeredGeneration || !this.isConnected || this.view !== '2d' || this.layout !== 'layered') return;
      this.#layeredEngine = layeredLayout;
      this.optionalLoadFailure = undefined;
      this.loading = !this.viewport.d3;
      this.loadFailed = false;
      if (this.viewport.d3) this.scene.rebuildSimulation();
      this.#paintGraph();
    }, () => {
      if (generation === this.#layeredGeneration && this.isConnected && this.layout === 'layered') {
        this.optionalLoadFailure = 'layered';
        this.loading = false;
        this.loadFailed = true;
      }
    }).finally(() => { if (this.#layeredLoad === pending) this.#layeredLoad = undefined; });
    this.#layeredLoad = pending;
    return pending;
  }

  /** Also settles the source pager's lazy registration and first render. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await awaitLazyChildren(this, super.getUpdateComplete());
    const pending = this.view !== '2d' ? this.#spatialLoad : this.layout === 'layered' ? this.#layeredLoad : undefined;
    if (pending) {
      await pending;
      if (this.isUpdatePending) return super.getUpdateComplete();
    }
    return complete;
  }

  private createSpatial(Controller: typeof GraphSpatialController): GraphSpatialController {
    return new Controller(this, {
    repaint: () => this.#paintGraph(),
    model: () => this.catalog.graphModel,
    columns: () => this.catalog.sourceMode ? undefined : this.#engineColumns,
    sourceMode: () => this.catalog.sourceMode,
    engineFallback: (detail) => {
      this.emit('lr-engine-fallback', detail);
      this.announcements.announceAssertive(this.localize('sentencePair', undefined, {
        first: this.localize(ENGINE_3D_REASON_MESSAGE[detail.reason]), second: this.localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]),
      }));
    },
    // Restrict the default-string slice to the lazy controller's possible keys.
    engineMessage: (key: Engine3dMessageKey) => this.localize(key),
    nodeRenderError: (detail) => { this.emit('lr-node-render-error', detail); this.announcements.announceAssertive(this.localize('graphCustomNodesError')); },
    effectNotice: (key) => this.announcements.announceAssertive(this.localize(key === 'graphGlowUnavailable' ? 'graphGlowUnavailable' : 'graphCustomNodesUnavailable')),
    categoryColors: () => this.scene.withCanvasColorResolver((resolve) => Array.from({ length: 8 }, (_, index) => resolve(categoricalPaletteColor(index)))),
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    pageText: (values) => this.localize('graphSpatialPage', undefined, values),
    viewport: () => ({ width: this.viewport.safeWidth, height: this.viewport.safeHeight }),
    messages: () => this.#spatialMessages(),
    communityText: (values) => this.localize('graphCommunity', undefined, values),
    nodeText: (node) => this.scene.nodeAccessibleText(node),
    edgeText: (edge) => this.scene.linkAccessibleText(edge),
    nodeTooltip: (node) => this.scene.nodeTooltipText(node),
    edgeTooltip: (edge) => this.scene.linkTooltipText(edge),
    nodeShape: (node) => this.scene.nodeShape(node),
    paint: (nodes, edges) => this.scene.withCanvasColorResolver((resolve) => {
      const css = this.viewport.computedStyle();
      const nodeDefault = css.getPropertyValue('--lr-graph-node-fill').trim() || css.getPropertyValue('--lr-color-brand').trim();
      const edgeDefault = css.getPropertyValue('--lr-graph-edge-color').trim() || css.getPropertyValue('--lr-color-border').trim();
      return {
        nodes: new Map(nodes.map(({ node }) => [node.id, resolve(this.scene.nodeFill(node) ?? nodeDefault)])),
        edges: new Map(edges.map((edge) => [graphLinkIdentity(edge), resolve(sanitizeNodeColor(edge.color) ?? edgeDefault)])),
        visibleEdges: new Set(edges.filter((edge) => this.scene.isInteractiveLink(edge, resolve, edgeDefault)).map(graphLinkIdentity)),
        text: resolve(css.getPropertyValue('--lr-color-text').trim()),
        labelHalo: resolve(css.getPropertyValue('--lr-color-surface').trim()),
        selected: resolve(css.getPropertyValue('--lr-graph-selected-color').trim() || css.getPropertyValue('--lr-color-success').trim()),
        font: css.getPropertyValue('--lr-font').trim() || css.fontFamily,
        fontSize: this.scene.edgeLabelFontPx(),
        dimmedOpacity: finiteRange(Number(css.getPropertyValue('--lr-graph-dimmed-opacity').trim() || 0.35), 0.35, 0, 1),
      };
    }),
    activate: (hit, event) => {
      if (this.catalog.sourceDiagramBlocked) return;
      if (hit.kind === 'node') {
        const position = this.spatial?.position(hit.id);
        if (!position) return;
        const current = this.actions.selectionActionAuthority();
        this.emit('lr-node-activate', { nodeId: hit.id, ...position });
        if (current()) this.actions.emitSelectionIntent('node', hit.id, event.ctrlKey || event.metaKey);
      } else this.actions.onLinkClick(hit.edge, event);
    },
    expand: (nodeId) => this.emit('lr-node-expand', { nodeId }),
    hover: (phase, hit) => {
      if (hit.kind === 'node') this.emit(phase === 'enter' ? 'lr-node-enter' : 'lr-node-leave', { nodeId: hit.id });
      else this.actions.emitEdgeHover(phase, this.actions.linkHoverDetail(hit.edge));
    },
    community: (community) => this.actions.onCommunityClick(community),
    cameraChanged: (camera) => this.emit('lr-camera-change', { camera }),
    viewChanged: () => this.emit('lr-graph-view-change', { view: this.view }),
    unavailable: () => this.announcements.announceAssertive(this.localize('graphSpatialUnavailable')),
    clearSelection: () => this.actions.clearSelection(),
    afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
    });
  }

  #spatialMessages(): Readonly<Record<string, string>> {
    return {
      customError: this.localize('graphCustomNodesError'), customUnavailable: this.localize('graphCustomNodesUnavailable'), glowUnavailable: this.localize('graphGlowUnavailable'),
      controls: this.localize('graphSpatialControls'),
      view3d: this.localize('graphView3d'), viewList: this.localize('graphViewList'),
      fit: this.localize('graphFit'), left: this.localize('graphOrbitLeft'), right: this.localize('graphOrbitRight'),
      up: this.localize('graphOrbitUp'), down: this.localize('graphOrbitDown'),
      instructions: this.localize('graphSpatialInstructions'), unavailable: this.localize('graphSpatialUnavailable'),
      zoomIn: this.localize('zoomIn'), zoomOut: this.localize('zoomOut'),
      previous: this.localize('previous'), next: this.localize('next'),
      dataList: this.localize('graphDataList'), noData: this.localize('noData'),
    };
  }

  constructor() {
    super();
    // Accessor defaults must appear in the first update so observers are armed.
    for (const name of ['renderer', 'fitTo', 'selectionMode'] as const) this.requestUpdate(name, undefined);
    new ThemeWatcher(this, () => {
      const reduced = prefersReducedMotion(this);
      if (reduced !== this.reducedMotion) {
        this.reducedMotion = reduced;
        if (reduced) this.scene.simulation?.stop();
        else if (this.viewport.visible && this.view === '2d' && this.scene.safeSeed == null) this.scene.simulation?.restart();
      }
      this.#invalidateStyleCaches();
      this.viewport.refreshRelativeSize();
      if (this.view !== '2d') this.spatial?.invalidate();
      else if (this.renderer === 'canvas') this.canvasSurface.markCanvasDirty();
    }, ['(prefers-reduced-motion: reduce)']);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'role' && oldValue !== value && !this.#syncingGraphHostRole) {
      this.#authorRole = value;
    }
  }

  #hostOwnsGraphSemantics(): boolean {
    return this.hasAttribute('aria-label');
  }

  #syncGraphHostRole(): void {
    if (this.#authorRole !== null) return;
    this.#syncingGraphHostRole = true;
    try {
      if (this.#hostOwnsGraphSemantics()) this.setAttribute('role', 'group');
      else this.removeAttribute('role');
    } finally {
      this.#syncingGraphHostRole = false;
    }
  }

  /**
   * Reparenting, adoption and themes can change inherited colors, visibility and text metrics
   * without a property update.
   */
  #invalidateStyleCaches(): void {
    this.scene.linkPaintVisibilityCache.clear();
    this.scene.resolvedCssColorCache.clear();
    this.scene.edgeLabelWidthCache.clear();
    this.scene.navigableLinksCache = undefined;
    this.canvasSurface.canvasScene = undefined;
    this.canvasSurface.pickDirty = true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) { this.#invalidateStyleCaches(); this.viewport.refreshRelativeSize(); }
    this.catalog.sourceInputs = undefined; this.catalog.syncGraphSource();
    // Detached property changes can replace the render node even if their values round-trip.
    // Rebind d3 on reconnect.
    if (this.#detachedGraphChanges.size) {
      for (const [key, previous] of this.#detachedGraphChanges)
        this.requestUpdate(key as keyof this, previous as this[keyof this]);
      this.#detachedGraphChanges.clear();
      this.#paintGraph();
    }
    this.reducedMotion = prefersReducedMotion(this);
    // A reparent can change container size without a property update. Re-arm both renderers
    // independently of d3. measureHostBox sets requested height itself because first mount
    // precedes willUpdate.
    if (this.fitTo === 'container') {
      this.viewport.syncHostResizeObserver();
      this.viewport.measureHostBox();
    }
    if (this.view === '2d') this.connect2d();
    else { this.loading = false; void this.ensureSpatial(); this.#paintGraph(); }
  }

  #setGraphVisibility(visible: boolean): void {
    const wasVisible = this.viewport.visible;
    this.viewport.visible = visible;
    if (!visible) this.scene.simulation?.stop();
    else if (!wasVisible) {
      if (!this.reducedMotion && this.scene.safeSeed == null && this.view === '2d' &&
        this.scene.simulation && this.scene.simulation.alpha() > this.scene.simulation.alphaMin()) this.scene.simulation.restart();
      if (this.canvasSurface.canvasDrawPending) { this.canvasSurface.canvasDrawPending = false; this.canvasSurface.scheduleCanvasDraw(); }
    }
  }

  private connect2d(): void {
    // Observe the host on entry to 2D, including reconnects, before loading d3.
    const Observer = this.viewport.ownerWindow?.IntersectionObserver;
    if (!this.#intersectionObserver && Observer) {
      this.#intersectionObserver = new Observer((entries) => {
        this.#setGraphVisibility(entries.at(-1)?.isIntersecting ?? true);
      });
      this.#intersectionObserver.observe(this);
    }
    // Restart an interrupted layered load before callers can read a settled updateComplete.
    if (this.hasUpdated && !this.loadFailed) void this.#ensureLayered();
    // Synchronous reparenting preserves the DOM and stopped simulation. Resume in place to keep
    // settled positions and avoid restarting the full animation.
    if (this.viewport.d3) {
      if (this.viewport.visible && !this.reducedMotion && this.scene.safeSeed == null) this.scene.simulation?.restart();
      // The canvas survives reparenting but its resize and DPR watchers do not. Re-arm them
      // without waiting for a property change.
      if (
        this.renderer === 'canvas' &&
        this.canvasEl &&
        this.canvasEl === this.viewport.zoomedEl
      ) {
        this.canvasSurface.ensureCanvasOwnerRealm();
        this.viewport.syncHostResizeObserver();
        this.canvasSurface.watchCanvasDpr();
        this.canvasSurface.markCanvasDirty();
      }
      return;
    }
    const generation = ++this.#loadGeneration;
    const pending = this.loadLibrary().then(async (mods) => {
      // Keep the server loading branch until Lit claims the hydration markers. A cached d3
      // import could otherwise replace the shadow tree. Client-only mounts need just the first
      // update.
      try {
        await super.getUpdateComplete();
      } catch {
        return;
      }
      await new Promise<void>((resolve) =>
        this.updateBrowserDerivedState(resolve)
      );
      if (generation !== this.#loadGeneration || !this.isConnected) return;
      this.loading = false;
      // Only a missing d3 module warrants a visible error and light-DOM alert. A disconnect does
      // not.
      if (!mods) {
        this.#d3LoadFailed = true;
        this.loadFailed = true;
        return;
      }
      this.#d3LoadFailed = false;
      this.loadFailed = false;
      this.viewport.d3 = mods;
      this.scene.rebuildSimulation();
    }).finally(() => { if (this.#libraryLoad === pending) this.#libraryLoad = undefined; });
    this.#libraryLoad = pending;
  }

  override disconnectedCallback(): void {
    this.viewport.finishDeferredCamera(false);
    this.catalog.disconnect();
    super.disconnectedCallback();
    this.#spatialGeneration++;
    this.#layeredGeneration++;
    this.#spatialLoad = undefined;
    this.#layeredLoad = undefined;
    this.spatial?.disconnect();
    this.#loadGeneration += 1;
    this.scene.simulation?.stop();
    this.canvasSurface.cancelGestures();
    // Retiring the tween also settles pending focusNode() and fit() calls.
    this.viewport.cancelCameraTween();
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = undefined;
    this.viewport.stopObservingSize();
    this.canvasSurface.stopDprWatch();
    this.canvasSurface.cancelFrames();
    this.actions.retireSvgHover();
    this.canvasSurface.canvasTooltipEl?.setAttribute('hidden', '');
    this.pendingGraphItemFocus = undefined;
    this.viewport.viewportChangeFrame.cancel();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.viewport.cancelCameraTween();
    this.catalog.sourceRestoreFocus = null;
    this.announcements.adopted();
    this.catalog.adopted();
    this.#invalidateStyleCaches();
    this.canvasSurface.ensureCanvasOwnerRealm();
  }

  /** Animates the camera so `id` centers in the viewport (the `width` x `height` viewBox), at
   *  `options.zoom` (clamped to `[minZoom, maxZoom]`) or the current scale when omitted. Resolves
   *  `true` on arrival; `false` for an id with no matching entry in `simNodes` -- there's nothing
   *  to center on. Announces `graphNodeFocused` through the shared light-DOM sink. Does not move DOM
   *  focus -- this is a camera operation, not a roving-focus one. */
  async focusNode(id: string, options?: { zoom?: number | undefined }): Promise<boolean> {
    if (this.catalog.sourceMode) {
      if (typeof id !== 'string' || !id.length || id.length + 5 > 65_536) return false;
      if (this.catalog.sourceList) return this.catalog.revealSourceRecord(`node:${id}`, false);
      this.catalog.sourceNavigation++; const current = this.catalog.sourceAuthority();
      if (!await this.catalog.ensureSourceScene(`node:${id}`, current) || !current()) return false;
      return this.#focusSceneNode(id, options, current);
    }
    if (this.#graphColumnsBlocked) return false;
    return this.#focusSceneNode(id, options);
  }

  async #focusSceneNode(id: string, options?: { zoom?: number }, currentSource: () => boolean = () => true): Promise<boolean> {
    if (this.catalog.sourceMode && this.view === '2d' && this.#libraryLoad) {
      await this.#libraryLoad;
      if (!currentSource() || !this.isConnected || this.view !== '2d') return false;
      await this.updateComplete;
      if (!currentSource() || !this.isConnected || this.view !== '2d') return false;
    }
    if (this.view !== '2d') {
      if (!this.isConnected) return false;
      await this.ensureSpatial();
      if (!this.isConnected || this._view === '2d' || !currentSource()) return false;
      const focused = this.spatial?.focusNode(id, options?.zoom);
      if (focused) {
        const columnRow = !this.catalog.sourceMode ? this.#engineColumns?.row(id) : undefined;
        const node = columnRow === undefined ? this.catalog.graphModel.nodes.find((candidate) => candidate.id === id) : { id, label: this.#engineColumns?.columns.labels?.[columnRow] };
        if (node) this.announcements.announcePolite(this.localize('graphNodeFocused', undefined, { label: this.scene.nodeAccessibleText(node) }));
      }
      return focused ?? false;
    }
    this.viewport.finishDeferredCamera(false);
    if (!this.loadFailed && (!this.hasUpdated || this.isConnected) && this.viewport.cameraNeedsLayout()) {
      const ready = await new Promise<boolean>(resolve => {
        this.viewport.deferredCamera = resolve;
        if (this.isConnected) this.viewport.syncHostResizeObserver();
      });
      if (!ready || !currentSource() || this.view !== '2d' || !this.isConnected) return false;
    }
    const node = this.simNodes.find((n) => n.id === id);
    if (!node || !this.viewport.d3 || !this.viewport.zoomedEl || !this.viewport.zoomBehavior) return false;
    const current = this.viewport.d3.zoomTransform(this.viewport.zoomedEl);
    const bounds = this.viewport.effectiveZoomBounds;
    const k = finiteRange(
      options?.zoom ?? (current.k as number),
      current.k as number,
      bounds.min,
      bounds.max
    );
    // A node removed mid-tween ends the move (resolving false) instead of flying to a stale point.
    const arrived = await this.viewport.tweenCamera(() =>
      this.scene.simNodeById.get(node.id) !== node ? null : this.viewport.d3!.zoomIdentity.translate(
        this.viewport.safeWidth / 2 - k * (node.x ?? 0),
        this.viewport.safeHeight / 2 - k * (node.y ?? 0)
      ).scale(k)
    );
    if (arrived && currentSource()) {
      this.graphLiveText = this.localize('graphNodeFocused', undefined, {
        label: this.scene.nodeAccessibleText(node),
      });
    }
    return arrived && currentSource();
  }

  /** Animates the camera to frame the bounding box of every currently visible node position (plus
   *  each node's own radius) at the largest scale that fits within `width` x `height` minus
   *  `padding` viewport-px on each side (clamped to `[minZoom, maxZoom]`). Silent -- no data
   *  changed, so no announcement. A no-op with no visible nodes. */
  fit(options?: { padding?: number | undefined }): void {
    if (this.#graphColumnsBlocked) return;
    if (this.view !== '2d') {
      if (this.spatial) this.spatial.fit(options?.padding);
      // The renderer's canvas is only measurable after the update that paints it.
      else if (this.isConnected) void this.ensureSpatial().then(() => this.updateComplete).then(() => { if (this.isConnected && this.view !== '2d') this.spatial?.fit(options?.padding); });
      return;
    }
    this.viewport.finishDeferredCamera(false);
    if (!this.loadFailed && (!this.hasUpdated || this.isConnected) && this.viewport.cameraNeedsLayout()) {
      this.viewport.deferredCamera = ready => { if (ready) this.fit(options); };
      if (this.isConnected) this.viewport.syncHostResizeObserver();
      return;
    }
    if (
      !this.viewport.d3 ||
      !this.viewport.zoomedEl ||
      !this.viewport.zoomBehavior ||
      !this.simNodes.length
    )
      return;
    const padding = finiteRange(options?.padding ?? 24, 24, 0);
    void this.viewport.tweenCamera(() => {
      const fitPoints: Array<{ x: number; y: number }> = [];
      for (const n of this.simNodes) {
        const r = this.scene.nodeRadius(n);
        fitPoints.push({ x: (n.x ?? 0) - r, y: (n.y ?? 0) - r });
        fitPoints.push({ x: (n.x ?? 0) + r, y: (n.y ?? 0) + r });
      }
      for (const entry of this.scene.visibleCommunities()) {
        for (const p of this.scene.communityHull(entry.members)) {
          fitPoints.push({ x: p.x - HULL_PADDING, y: p.y - HULL_PADDING });
          fitPoints.push({ x: p.x + HULL_PADDING, y: p.y + HULL_PADDING });
        }
      }
      const box = extent(fitPoints, (point) => point.x, (point) => point.y);
      if (!box) return null;
      const { minX, maxX, minY, maxY } = box;
      const bounds = this.viewport.effectiveZoomBounds;
      const transform = fitTransform(
        { minX, minY, maxX, maxY },
        { width: this.viewport.safeWidth, height: this.viewport.safeHeight },
        padding,
        bounds,
      );
      return this.viewport.d3!.zoomIdentity.translate(
        transform.x,
        transform.y
      ).scale(transform.zoom);
    });
  }

  private explicitRefresh = false;
  #cursorUpdate = false;
  #paintUpdate = true;
  #svgTemplate?: TemplateResult;
  #svgCursorElement?: HTMLElement | SVGElement;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.explicitRefresh = true;
    // Lit requests the first update during super(), before the navigator is constructed.
    this.catalog?.requestUpdate(args[0]);
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues): void {
    const sourceSceneChanged = this.catalog.prepare(changed, this.announcements);
    if (changed.has('view')) {
      this.#spatialGeneration++; this.#spatialLoad = undefined;
      if (this.view !== '2d') { this.#layeredGeneration++; this.#layeredLoad = undefined; }
    }
    if ((this.optionalLoadFailure === 'spatial' && this.view === '2d') ||
      (this.optionalLoadFailure === 'layered' && (this.view !== '2d' || this.layout !== 'layered'))) {
      this.optionalLoadFailure = undefined;
    }
    this.loadFailed = this.view !== '2d'
      ? this.optionalLoadFailure === 'spatial'
      : this.#d3LoadFailed || (this.layout === 'layered' && this.optionalLoadFailure === 'layered');
    if (changed.has('layout') && this.layout !== 'layered') {
      this.#layeredGeneration++; this.#layeredLoad = undefined;
      if (this.view === '2d') this.loading = !this.viewport.d3 && !this.loadFailed;
    }
    if (this.view !== '2d' && !this.loadFailed && !this.catalog.sourceList) void this.ensureSpatial();
    if (this.view === '2d' && this.layout === 'layered' && !this.loadFailed) void this.#ensureLayered();
    super.willUpdate(changed);
    if (changed.has('view') && this.isConnected) {
      if (this.view !== '2d') {
        this.#loadGeneration += 1;
        this.scene.simulation?.stop();
        this.viewport.cancelCameraTween();
        this.canvasSurface.cancelGestures();
        this.canvasSurface.cancelFrames();
        // SVG hover belongs to the 2D surface being left; returning starts from no hover.
        this.actions.retireSvgHover();
        this.viewport.viewportChangeFrame.cancel();
        this.canvasSurface.stopDprWatch();
        this.#intersectionObserver?.disconnect();
        this.#intersectionObserver = undefined;
        this.viewport.zoomedEl = undefined;
        this.svgSurface.gEl = undefined;
        this.scene.boundNodeEls = new WeakSet();
        this.viewport.syncHostResizeObserver();
      } else if (changed.get('view') !== undefined) {
        this.spatial?.disconnect();
        this.connect2d();
        if (this.viewport.d3) this.scene.rebuildSimulation();
      }
    }
    if (changed.has('renderer') && changed.get('renderer') !== undefined) {
      this.canvasSurface.cancelGestures();
      if (this.renderer !== 'canvas') {
        this.canvasSurface.retire();
      }
    }
    // Blocked columns render only the error part, which waits on no optional module.
    this.loading = this.view === '2d' && !this.loadFailed && !this.#graphColumnsBlocked &&
      (!this.viewport.d3 || (this.layout === 'layered' && !this.#layeredEngine));
    this.#announceBlockedColumns();
    // Set requested height for rendering as well as connect-time measurement.
    if (changed.has('height') || changed.has('width')) this.viewport.syncRequestedHeightVar();
    // Discard the old container box so this update recenters on explicit dimensions and re-entry
    // measures afresh.
    if (changed.has('fitTo') && this.fitTo !== 'container')
      this.containerSize = null;
    // Measure before the first render to avoid a fallback-size frame. The observer handles later
    // resizes.
    if (this.fitTo === 'container' && !this.containerSize) this.viewport.measureHostBox();
    const cursorOnly = !this.explicitRefresh && changed.size > 0 && [...changed.keys()].every(
      (key) => key === 'activeGraphItem' || key === 'graphLiveText'
    );
    this.#paintUpdate = this.explicitRefresh || ![...changed.keys()].every(key => [
      'activeGraphItem', 'graphLiveText', 'selectedNodeIds', 'selectedEdgeIds',
      'dimmedNodeIds', 'dimmedEdgeIds', 'minZoom', 'maxZoom', 'camera', 'focusNodeId', 'selectionMode',
    ].includes(String(key)));
    this.#cursorUpdate = cursorOnly;
    if (this.#paintUpdate) {
      const geometryOnly = !this.explicitRefresh && [...changed.keys()].every(key =>
        ['width', 'height', 'containerSize', 'fitTo'].includes(String(key)));
      if (geometryOnly) {
        // Retain numeric colors across resizes. Contextual colors may inherit different CSS.
        for (const value of this.scene.resolvedCssColorCache.keys())
          if (!/^(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%+/-]+\))$/i.test(value))
            this.scene.resolvedCssColorCache.delete(value);
      } else this.scene.resolvedCssColorCache.clear();
    }
    this.explicitRefresh = false;
    // Non-cursor updates can change link navigability without a structural change.
    if (this.#paintUpdate) this.scene.navigableLinksCache = undefined;
    this.#syncGraphHostRole();
    if (!this.isMounting && this.view === '2d' && (changed.has('nodeRenderer') || changed.has('view')) && this.nodeRenderer != null) {
      this.scheduleAfterUpdate(() => { if (this.isConnected && this.view === '2d' && this.nodeRenderer != null) this.announcements.announceAssertive(this.localize('graphCustomNodesUnavailable')); }, 'graph-custom-nodes-unavailable');
    }
    if (!this.isMounting && this.view === '2d' && (changed.has('glow') || changed.has('view')) && this.glow === true) {
      this.scheduleAfterUpdate(() => { if (this.isConnected && this.view === '2d' && this.glow === true) this.announcements.announceAssertive(this.localize('graphGlowUnavailable')); }, 'graph-glow-unavailable');
    }
    if (this.view !== '2d') {
      this.spatial?.prepare();
      if (this.focusNodeId == null) this.lastAppliedFocusNodeId = null;
      else if (!this.catalog.sourceMode && this.focusNodeId !== this.lastAppliedFocusNodeId && this.spatial?.focusNode(this.focusNodeId))
        this.lastAppliedFocusNodeId = this.focusNodeId;
      this.isMounting = false;
      return;
    }
    const wasMounting = this.isMounting;
    this.isMounting = false;
    // Rebuild in willUpdate so simNodes and simLinks join this render. An equal hiddenTypes list
    // leaves the structure intact.
    const hiddenTypesChanged =
      changed.has('hiddenTypes') &&
      !sameIds(
        canonicalIdentityList((changed.get('hiddenTypes') as string[] | undefined) ?? []),
        canonicalIdentityList(this.hiddenTypes)
      );
    const structureChanged =
      this.viewport.d3 &&
      (sourceSceneChanged || changed.has('sourceModelVersion') || (!this.catalog.sourceMode && (changed.has('nodes') ||
        changed.has('edges'))) ||
        hiddenTypesChanged ||
        changed.has('layout') ||
        (this.layout === 'layered' && changed.has('edgeDistance')));
    const graphItemsChanged = Boolean(
      structureChanged || changed.has('simNodes') || changed.has('communities')
    );
    const activePart =
      shadowFocusTarget(this)?.getAttribute('part') ?? '';
    const focusedGraphItem = ['node', 'link', 'hull', 'cursor-item'].includes(activePart);
    const hadGraphItemFocus = graphItemsChanged && focusedGraphItem;
    if (!graphItemsChanged && focusedGraphItem && !wasMounting &&
      (changed.has('nodeTypes') || changed.has('renderer') || changed.has('withEdgeLabels') || changed.has('nodeLabels')))
      this.#repairGraphItemFocus = this.scene.normalizedGraphItem();
    const previousIndex = this.scene.normalizedGraphItem();
    const previousIdentity = graphItemsChanged
      ? this.scene.graphItemIdentity(previousIndex)
      : undefined;

    if (structureChanged && this.isConnected) {
      this.scene.rebuildSimulation();
      if (this.renderer === 'svg' && this.simNodes.length + this.simLinks.length > 1_000)
        devWarnOnce(
          'lr-graph-svg-scale',
          '<lr-graph>: renderer="svg" draws every node and link as DOM; use renderer="canvas" above about 1,000 of them.'
        );
      const hovered = this.actions.svgHoverNodeId;
      if (hovered != null && !this.scene.simNodeById.has(hovered)) {
        this.actions.svgHoverNodeId = undefined;
        this.emit('lr-node-leave', { nodeId: hovered });
      }
      const hover = this.actions.canvasHover;
      if (
        hover?.kind === 'node' ? !this.scene.simNodeById.has(hover.id)
          : hover?.kind === 'link' && !this.simLinks.some((link) => this.scene.linkKey(link) === hover.id)
      )
        this.canvasSurface.updateCanvasHover(undefined);
      // previousIndex may have repopulated the cache from old simLinks before the rebuild.
      this.scene.navigableLinksCache = undefined;
    }
    // Checking after rebuild also catches simNodes replaced by data or visibility changes.
    if (graphItemsChanged) {
      this.scene.visibleCommunitiesCache = undefined;
      const retainedIndex = previousIdentity
        ? this.scene.graphItemIndex(previousIdentity)
        : -1;
      const nextIndex =
        retainedIndex >= 0
          ? retainedIndex
          : this.scene.normalizedGraphItem(previousIndex);
      this.activeGraphItem = nextIndex >= 0 ? nextIndex : 0;
      if (hadGraphItemFocus) {
        this.pendingGraphItemFocus = nextIndex >= 0 ? nextIndex : 'base';
        if (nextIndex >= 0)
          this.graphLiveText = this.scene.graphItemAnnouncement(nextIndex);
      }
    }
    // Include live text in this render. Duplicate and blank IDs leave the canonical selection
    // unchanged.
    const selectedNodeIdsChanged =
      changed.has('selectedNodeIds') &&
      !sameIds(
        canonicalIdentityList((changed.get('selectedNodeIds') as string[] | undefined) ?? []),
        canonicalIdentityList(this.selectedNodeIds)
      );
    const selectedLinkIdsChanged =
      changed.has('selectedEdgeIds') &&
      !sameIds(
        canonicalIdentityList((changed.get('selectedEdgeIds') as string[] | undefined) ?? []),
        canonicalIdentityList(this.selectedEdgeIds)
      );
    if ((selectedNodeIdsChanged || selectedLinkIdsChanged) && !wasMounting) {
      this.graphLiveText = this.localize('graphSelectionCount', undefined, {
        count: getNumberFormat(this.effectiveLocale).format(
          canonicalIdentityList(this.selectedNodeIds).length +
            canonicalIdentityList(this.selectedEdgeIds).length
        ),
      });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loadFailed || this.view !== '2d') this.viewport.finishDeferredCamera(false);
    if (this.catalog.sourceMode) ensureLazyChildren(this, GRAPH_CHILDREN);
    this.catalog.afterUpdate();
    if (this.catalog.sourceMode && this.focusNodeId && this.focusNodeId !== this.lastAppliedFocusNodeId && (!this.loading || this.view !== '2d')) {
      this.scheduleAfterUpdate(() => {
        const id = this.focusNodeId;
        if (this.catalog.sourceMode && id && id !== this.lastAppliedFocusNodeId && (!this.loading || this.view !== '2d')) {
          this.lastAppliedFocusNodeId = id;
          void this.focusNode(id);
        }
      }, 'graph-source-focus');
    }
    if (!this.isConnected) {
      for (const [key, previous] of changed)
        if (!this.#detachedGraphChanges.has(key)) this.#detachedGraphChanges.set(key, previous);
      return;
    }
    if (this.view !== '2d') {
      this.setAttribute('aria-busy', 'false');
      this.spatial?.update(this.#paintUpdate);
      return;
    }
    this.setAttribute('aria-busy', String(this.loading));

    const announceGraphText =
      this.#graphAnnouncementsReady &&
      changed.has('graphLiveText') &&
      this.graphLiveText !== '';
    if (!this.loading && !this.loadFailed) this.#graphAnnouncementsReady = true;
    if (announceGraphText)
      this.announcements.announcePolite(this.graphLiveText);
    if (
      changed.has('loadFailed') &&
      changed.get('loadFailed') !== undefined &&
      this.loadFailed
    ) {
      this.announcements.announceAssertive(
        this.localize('graphMissingLibrary')
      );
    }

    // Keep measuring when fitTo or renderer changes while d3 is loading or unavailable.
    if (changed.has('fitTo') || changed.has('renderer'))
      this.viewport.syncHostResizeObserver();

    if (!this.viewport.d3) return;
    if (
      !changed.has('nodes') &&
      !changed.has('edges') &&
      !changed.has('hiddenTypes')
    ) {
      // A single update can change both sizing and forces. Recenter on explicit dimensions or
      // container resize without rebuilding or losing settled positions.
      if (
        changed.has('width') ||
        changed.has('height') ||
        changed.has('containerSize') ||
        changed.has('fitTo')
      ) {
        this.scene.simulation?.force(
          'center',
          this.viewport.d3.forceCenter(this.viewport.safeWidth / 2, this.viewport.safeHeight / 2)
        );
        this.scene.simulation?.alpha(0.1).restart();
      }
      if (changed.has('chargeStrength') || changed.has('edgeDistance')) {
        if (changed.has('chargeStrength'))
          this.scene.chargeForce?.strength(this.scene.safeChargeStrength);
        if (changed.has('edgeDistance'))
          this.scene.linkForce?.distance(this.scene.safeLinkDistance);
        this.scene.simulation?.alpha(0.3).restart();
      }
    }
    this.svgSurface.applyInteractions(changed);
    const cursorOnly = this.#cursorUpdate;
    if (this.renderer === 'svg') {
      if (!cursorOnly) {
        this.actions.svgCursorItems = [
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="node"]'),
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="link"][tabindex]'),
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="hull"]'),
        ];
      }
      const next = this.actions.svgCursorItems[this.scene.normalizedGraphItem()];
      if (this.#svgCursorElement !== next) this.#svgCursorElement?.setAttribute('tabindex', '-1');
      next?.setAttribute('tabindex', '0');
      this.#svgCursorElement = next;
    }
    if (this.renderer === 'canvas' && cursorOnly) this.canvasSurface.scheduleCanvasDraw();
    else this.canvasSurface.applyCanvasInteractions(changed, this.#paintUpdate);
    this.viewport.resumeMeasuredCamera();
    if (this.focusNodeId == null) {
      this.lastAppliedFocusNodeId = null;
    } else if (
      !this.catalog.sourceMode && this.focusNodeId !== this.lastAppliedFocusNodeId &&
      this.scene.simNodeById.has(this.focusNodeId)
    ) {
      this.lastAppliedFocusNodeId = this.focusNodeId;
      void this.focusNode(this.focusNodeId);
    }
    if (!this.viewport.visible) this.scene.simulation?.stop();
    this.svgSurface.updateFocusHalo();
    const pendingFocus = this.pendingGraphItemFocus;
    if (pendingFocus !== undefined) {
      this.pendingGraphItemFocus = undefined;
      if (pendingFocus === 'base') {
        (
          this.renderRoot.querySelector('[part="canvas"], [part="svg"], [part="base"][tabindex]') as
            | HTMLElement
            | SVGElement
            | null
        )?.focus();
      } else {
        this.actions.focusGraphItemElement(pendingFocus);
      }
    }
    // If a shape, renderer or label wrapper replaced the focused element, restore the item only
    // when focus was lost.
    const repair = this.#repairGraphItemFocus;
    this.#repairGraphItemFocus = undefined;
    if (repair !== undefined && repair >= 0 && !activeElementIn(this.shadowRoot)) {
      if (!this.actions.focusIsElsewhere()) this.actions.focusGraphItemElement(repair);
    }
  }

  /**
   * During settling and dragging, write positions directly. Per-element d3 selections allocate
   * on every tick, and reactive assignments would rerender the entire graph.
   */
  private onTick(): void {
    this.scene.syncDanglingStubTargets();
    // Preserve mid-drag and mid-settle positions across visibility toggles before the next
    // rebuild.
    for (const n of this.simNodes) {
      if (n.x != null && n.y != null) {
        const position = this.scene.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        position.x = n.x;
        position.y = n.y;
        this.scene.lastPositionById.set(n.id, position);
      }
    }
    if (this.renderer === 'canvas') {
      if (this.canvasSurface.canvasScene) this.canvasSurface.refreshCanvasGeometry(this.canvasSurface.canvasScene);
      this.canvasSurface.markCanvasCameraDirty();
      this.viewport.scheduleViewportChange();
      return;
    }
    this.svgSurface.tick();
  }

  /** Returns a node's current position in the graph's local drawing space. */
  getNodePosition(id: string): { x: number; y: number } | undefined {
    if (this.#graphColumnsBlocked) return undefined;
    if (this.view !== '2d') {
      const position = this.getNodePosition3d(id);
      return position ? { x: position.x, y: position.y } : undefined;
    }
    const node = this.simNodes.find((candidate) => candidate.id === id);
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y))
      return undefined;
    return { x: node.x!, y: node.y! };
  }

  /** World x/y/z in spatial/list view, or undefined for a missing/hidden node or view="2d".
   * The returned point is an immutable copy and never a projected screen position. */
  getNodePosition3d(id: string): LyraGraphPosition | undefined {
    if (!this.catalog.sourceMode && this.graphColumns !== undefined && this.#engineColumnsInvalid) return undefined;
    if (this.view === '2d') return undefined;
    if (this.spatial) return this.spatial.position(id);
    if (!this.catalog.sourceMode && this.#engineColumns) { const row = this.#engineColumns.row(id), positions = this.#engineColumns.data.positions; return row === undefined ? undefined : positions ? Object.freeze({ x: positions[row * 3]!, y: positions[row * 3 + 1]!, z: positions[row * 3 + 2]! }) : spatialNodePosition({ id }); }
    const node = this.scene.visibleNodes().find(candidate => candidate.id === id);
    return node ? spatialNodePosition(node) : undefined;
  }

  /** Projected CSS pixels relative to this element's border-box top-left. Undefined for list
   * view, missing/hidden nodes, a spatial point behind the near plane or a 3D surface without a
   * visible box. Add the host's viewport
   * rect left/top to anchor a viewport-positioned overlay. This method does not move the camera. */
  getNodeScreenPosition(id: string): { x: number; y: number } | undefined {
    if (this.#graphColumnsBlocked) return undefined;
    if (this.view !== '2d') return this.spatial?.screenPosition(id);
    const position = this.getNodePosition(id);
    if (!position || !this.viewport.zoomedEl || !this.viewport.d3) return undefined;
    const hostRect = this.getBoundingClientRect();
    const rect = this.viewport.zoomedEl.getBoundingClientRect();
    const camera = this.viewport.d3.zoomTransform(this.viewport.zoomedEl);
    const x = position.x * camera.k + camera.x, y = position.y * camera.k + camera.y;
    if ('getScreenCTM' in this.viewport.zoomedEl) {
      const matrix = this.viewport.zoomedEl.getScreenCTM();
      if (!matrix) return undefined;
      return { x: matrix.a * x + matrix.c * y + matrix.e - hostRect.left, y: matrix.b * x + matrix.d * y + matrix.f - hostRect.top };
    }
    // The canvas camera works in layout pixels; the result, like the SVG branch, is visual pixels.
    const scale = layoutScale(this.viewport.zoomedEl);
    return { x: rect.left - hostRect.left + x * scale.x, y: rect.top - hostRect.top + y * scale.y };
  }

  override render(): TemplateResult {
    if (this.catalog.navigatorOnly) return html`<div class="source-layout source-list">${this.catalog.renderSourceNavigator()}</div>`;
    const svg = this.view === '2d' && this.renderer === 'svg';
    const result = svg && this.#cursorUpdate && this.#svgTemplate
      ? this.#svgTemplate : this.#renderGraph();
    this.#svgTemplate = svg ? result : undefined;
    const content = this.catalog.renderWithDiagram(result);
    return html`${content}${svg ? html`<div part="live-region" class="sr-only" aria-hidden="true">${
      this.graphLiveText || (this.scene.normalizedGraphItem() >= 0
        ? this.scene.graphItemAnnouncement(this.scene.normalizedGraphItem()) : '')
    }</div>` : nothing}`;
  }

  #renderGraph(): TemplateResult {
    if (this.#graphColumnsBlocked) return html`<div part="base"><p part="error">${this.localize('largeDataInvalid')}</p></div>`;
    const nodeLimit = this.catalog.sourceMode || this.graphColumns !== undefined ? undefined : publicCollectionTruncation(this, 'nodes');
    const edgeLimit = this.catalog.sourceMode || this.graphColumns !== undefined ? undefined : publicCollectionTruncation(this, 'edges');
    const limitNotices = html`${this.view === '2d' && this.nodeRenderer != null ? html`<p part="custom-node-notice">${this.localize('graphCustomNodesUnavailable')}</p>` : nothing}${this.view === '2d' && this.glow === true ? html`<p part="glow-notice">${this.localize('graphGlowUnavailable')}</p>` : nothing}${nodeLimit ? html`<p part="limit" role="note">${this.localize('graphNodeLimit', undefined, {
      shown: getNumberFormat(this.effectiveLocale).format(nodeLimit.retained),
      total: getNumberFormat(this.effectiveLocale).format(nodeLimit.source),
    })}</p>` : nothing}${edgeLimit ? html`<p part="limit" role="note">${this.localize('graphEdgeLimit', undefined, {
      shown: getNumberFormat(this.effectiveLocale).format(edgeLimit.retained),
      total: getNumberFormat(this.effectiveLocale).format(edgeLimit.source),
    })}</p>` : nothing}`;
    if (this.view !== '2d' && this.spatial) return this.spatial.render(limitNotices);
    if (this.view !== '2d') return html`<div part="base"><span part=${this.loadFailed ? 'error' : 'loading'}>${this.localize(this.loadFailed ? 'graphSpatialUnavailable' : 'loading')}</span>${limitNotices}</div>`;
    if (this.loading) {
      return html`<div part="base"
          ><lr-skeleton
            shape="rect"
            .announce=${false}
            style=${styleMap({ '--lr-skeleton-w': `${this.viewport.safeWidth}px`, '--lr-skeleton-h': `${this.viewport.safeHeight}px` })}
          ></lr-skeleton
          ><span class="sr-only loading-label">${this.localize('loading')}</span
          >${limitNotices}</div>`;
    }
    if (this.loadFailed) {
      return html`<div part="base"><div part="error">${this.localize('graphMissingLibrary')}</div>${limitNotices}</div>`;
    }
    if (!this.catalog.graphModel.nodes.length) {
      // Programmatically focusable only, so focus that was on a removed last item stays in the graph.
      return html`<div part="base" tabindex="-1"><div part="empty">${this.localize('noData')}</div>${limitNotices}</div>`;
    }
    if (this.renderer === 'canvas') {
      const hostOwnsGraphSemantics = this.#hostOwnsGraphSemantics();
      const index = this.scene.normalizedGraphItem();
      const identity = this.scene.graphItemIdentity(index);
      const node = identity?.kind === 'node' ? this.simNodes[index] : undefined;
      const link = identity?.kind === 'link'
        ? this.scene.navigableLinks()[index - this.scene.linkIndexBase()] : undefined;
      const community = identity?.kind === 'community'
        ? this.scene.visibleCommunities()[index - this.scene.communityIndexBase()] : undefined;
      const activate = (event: MouseEvent | KeyboardEvent) => {
        if (node) this.actions.onNodeClick(node, event);
        else if (link) this.actions.onLinkClick(link, event);
        else if (community) this.actions.onCommunityClick(community.community);
      };
      return html`<div part="base"
          ><canvas
            part="canvas"
            role=${hostOwnsGraphSemantics ? nothing : 'group'}
            aria-label=${hostOwnsGraphSemantics
              ? nothing
              : this.label ??
                this.accessibleLabel ??
                this.localize('graphDiagram', undefined, {
                  nodeCount: getNumberFormat(this.effectiveLocale).format(
                    this.simNodes.length
                  ),
                  linkCount: getNumberFormat(this.effectiveLocale).format(
                    this.simLinks.length
                  ),
                })}
            tabindex=${this.scene.graphItemCount() ? '-1' : '0'}
          ></canvas
          ><div part="tooltip" hidden></div
          >${limitNotices}<div part="live-region" class="sr-only" aria-hidden="true"
            >${this.graphLiveText ||
            (this.scene.normalizedGraphItem() >= 0
              ? this.scene.graphItemAnnouncement(this.scene.normalizedGraphItem())
              : '')}</div
          >${this.scene.renderDataList()}<div
            part="cursor-items"
            class="sr-only"
            role="list"
            @keydown=${(event: KeyboardEvent) => {
              if (event.key === 'Escape') this.actions.clearSelection();
            }}
            @focusout=${() => this.canvasSurface.scheduleCanvasDraw()}
            >${identity ? html`<div role="listitem" aria-posinset=${index + 1} aria-setsize=${this.scene.graphItemCount()}
              ><!-- hit-area-exempt: offscreen virtual cursor; the canvas owns pointer hit targets. --><button
                part="cursor-item"
                type="button"
                tabindex="0"
                aria-label=${node ? this.scene.nodeAccessibleText(node) : link ? this.scene.linkAccessibleText(link) : this.scene.graphItemText(index)}
                aria-pressed=${identity.kind !== 'community' && this.selectionMode !== 'none'
                  ? String(this.scene.isSelected(identity.kind, identity.id)) : nothing}
                aria-current=${identity.kind !== 'community' ? this.scene.paintedCurrent(identity.kind, identity.id) : nothing}
                @focus=${() => {
                  this.actions.onGraphItemFocus(index);
                  this.canvasSurface.scheduleCanvasDraw();
                }}
                @keydown=${(event: KeyboardEvent) => this.actions.onGraphKeyDown(event, index, activate)}
                @click=${activate}
              ></button
            ></div>` : nothing}</div
        ></div>`;
    }
    return this.svgSurface.render(limitNotices, this.#hostOwnsGraphSemantics());
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-graph': LyraGraph;
  }
}
