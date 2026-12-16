export type {} from '../../overlays/skeleton/skeleton.class.js';
import { graphSourceCountText } from '../../../internal/graph-source-messages.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { revealWithinScrollParent } from '../../../internal/scroll-region.js';
import { renderNativeSearch } from '../../../internal/native-search.js';
import { nativeSearchStyles } from '../../../internal/native-search.styles.js';
import { watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { isRovingTargetAvailable, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import type { LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from './graph-node-renderer.js';
export type { LyraGraphNodeRenderContext, LyraGraphNodeMesh, LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from './graph-node-renderer.js';
import { ENGINE_3D_PREFERENCE, ENGINE_3D_REASON_MESSAGE, ENGINE_3D_SHOWING_MESSAGE, type Engine3dPreference, type Engine3dFallbackDetail, type Engine3dMessageKey } from '../../../internal/engine-3d.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import { admitGraphEngineColumns, type GraphEngineColumns } from './graph-engine-columns.js';
import { graphWebglCamera } from './graph-webgl-engine.js';
import { GraphSourceCompositionController } from './graph-source-composition.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraGraphSource, LyraGraphRecord, LyraGraphSourceQuery, LyraGraphSourceSummary, LyraSourceRecord } from '../../../data-sources.js';
import { GraphSourceController } from './graph-source-controller.js';
import { SourcePageController, resolveSourceSelection } from '../../../internal/source-page-controller.js';
import { sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import { findSourceRow } from '../../../internal/source-row.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import {
  html,
  nothing,
  svg,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { applyComposedFocusRepair, captureComposedFocusRepair, type ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { parseCssTimeToken } from '../../../internal/css-motion-time.js';
import { literalSetConverter, optionalLiteralSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { styles } from './graph.styles.js';
import {
  loadD3,
  type D3ForceLink,
  type D3ForceManyBody,
  type D3Modules,
  type D3Simulation,
  type D3SimulationLinkDatum,
  type D3SimulationNodeDatum,
  type D3ZoomBehavior,
  type D3ZoomTransform,
} from './graph-loader.js';
import {
  convexHull,
  hullPathD,
  hullCentroidX,
  hullTopY,
  type HullPoint,
} from './graph-hull.js';
import {
  EXPAND_BADGE_OFFSET,
  EXPAND_BADGE_R,
  drawGraphScene,
  drawPickingScene,
  pickColorToIndex,
  shapeHalfSide,
  type CanvasCamera,
  type CanvasScene,
} from './graph-canvas.js';
import type { GraphSpatialController } from './graph-spatial-controller.js';
import { normalizeGraphCamera, spatialNodePosition } from './graph-spatial-model.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import {
  clampIndex,
  finiteNumber,
  finiteRange,
  finiteInteger,
  extent,
} from '../../../internal/numbers.js';
import { displayedSourcePage, normalizeSourcePage, normalizeSourcePageSize, sourcePageOfRecord } from '../../../internal/source-paging.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { requireOwnDataValue } from '../../../internal/data-descriptors.js';
import { activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import {
  admittedLinkDash,
  copyGraphLinkIdentity,
  graphLengthConverter,
  graphLinkIdentity,
  normalizeGraphModel,
  ownGraphText,
  type LyraGraphCamera,
  type LyraGraphPosition,
  type LyraGraphView,
  type LyraGraphCommunity,
  type LyraGraphEdge,
  type LyraGraphNode,
  type NormalizedGraphModel,
} from './graph-model.js';
export type {
  LyraGraphCamera,
  LyraGraphPosition,
  LyraGraphView,
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
} from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphCommunity, LYRA_DEFAULT_graphCustomNodesError, LYRA_DEFAULT_graphCustomNodesUnavailable, LYRA_DEFAULT_graphDataList, LYRA_DEFAULT_graphDataListLimit, LYRA_DEFAULT_graphDiagram, LYRA_DEFAULT_graphEdgeLimit, LYRA_DEFAULT_graphExpandableItem, LYRA_DEFAULT_graphFit, LYRA_DEFAULT_graphGlowUnavailable, LYRA_DEFAULT_graphItemAnnouncement, LYRA_DEFAULT_graphLink, LYRA_DEFAULT_graphMissingLibrary, LYRA_DEFAULT_graphNode, LYRA_DEFAULT_graphNodeFocused, LYRA_DEFAULT_graphNodeLimit, LYRA_DEFAULT_graphNodesHidden, LYRA_DEFAULT_graphOrbitDown, LYRA_DEFAULT_graphOrbitLeft, LYRA_DEFAULT_graphOrbitRight, LYRA_DEFAULT_graphOrbitUp, LYRA_DEFAULT_graphSelectionCount, LYRA_DEFAULT_graphSpatialControls, LYRA_DEFAULT_graphSpatialInstructions, LYRA_DEFAULT_graphSpatialPage, LYRA_DEFAULT_graphSpatialUnavailable, LYRA_DEFAULT_graphTypedNode, LYRA_DEFAULT_graphView3d, LYRA_DEFAULT_graphViewList } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dError, LYRA_DEFAULT_engine3dLoading, LYRA_DEFAULT_engine3dShowingBuiltin, LYRA_DEFAULT_engine3dShowingList, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_graphSourceAllRecords, LYRA_DEFAULT_graphSourceBothDirections, LYRA_DEFAULT_graphSourceCoverageAggregate, LYRA_DEFAULT_graphSourceCoverageComplete, LYRA_DEFAULT_graphSourceCoverageNeighborhood, LYRA_DEFAULT_graphSourceDirection, LYRA_DEFAULT_graphSourceEdgeCount, LYRA_DEFAULT_graphSourceEdges, LYRA_DEFAULT_graphSourceIncidentEdges, LYRA_DEFAULT_graphSourceNodeCount, LYRA_DEFAULT_graphSourceNodes, LYRA_DEFAULT_graphSourceRecordMissing, LYRA_DEFAULT_graphSourceRecords, LYRA_DEFAULT_graphSourceRecordsError, LYRA_DEFAULT_graphSourceSceneError, LYRA_DEFAULT_graphSourceShownEdges, LYRA_DEFAULT_graphSourceShownNodes, LYRA_DEFAULT_graphSourceTotals, LYRA_DEFAULT_largeDataInvalid, LYRA_DEFAULT_loading, LYRA_DEFAULT_neighborDirectionIn, LYRA_DEFAULT_neighborDirectionOut, LYRA_DEFAULT_next, LYRA_DEFAULT_noData, LYRA_DEFAULT_previous, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_sentencePair, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Complete host-owned node/edge catalog with bounded graph scenes. Source edges require stable IDs. */
export type GraphSource = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
type GraphSourceValue = LyraGraphRecord<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
type GraphSourceRecord = LyraSourceRecord<GraphSourceValue>;
// Source navigation registers the pager the first time it renders.
const GRAPH_CHILDREN = { pagination: () => import('../../lr-pagination.js') };
const EMPTY_SOURCE_QUERY: LyraGraphSourceQuery = Object.freeze({ kind: 'nodes', search: '', centerKey: null, direction: 'both', nodeTypes: Object.freeze([]) });
function graphSourceField(value: unknown, key: PropertyKey): unknown {
  if (value === null || typeof value !== 'object') throw new TypeError('Invalid graph record');
  return requireOwnDataValue(value, key, 'Accessor graph record');
}
function graphSourceRows(raw: unknown, limit: number): readonly GraphSourceRecord[] {
  if (!Array.isArray(raw)) throw new TypeError('Invalid graph records');
  const length = sourceCount(graphSourceField(raw, 'length'));
  if (length > limit) throw new RangeError('Graph record limit exceeded');
  let units = 0;
  const text = (value: unknown, required = false): string | undefined => {
    if (value === undefined && !required) return undefined;
    if (typeof value !== 'string' || (required && !value.length) || value.length > 65_536 || (units += value.length) > 2_000_000) throw new TypeError('Invalid graph record text');
    return value;
  };
  const rows: GraphSourceRecord[] = [];
  for (let index = 0; index < length; index++) {
    const entry = graphSourceField(raw, index);
    const key = text(graphSourceField(entry, 'key'), true)!;
    const order = sourceCount(graphSourceField(entry, 'order'));
    const record = graphSourceField(entry, 'value');
    const kind = graphSourceField(record, 'kind');
    if (kind !== 'node' && kind !== 'edge') throw new TypeError('Invalid graph record kind');
    const rawValue = graphSourceField(record, 'value');
    const id = text(graphSourceField(rawValue, 'id'), true)!;
    if (key !== `${kind}:${id}`) throw new TypeError('Invalid graph record identity');
    const label = text(graphSourceField(rawValue, 'label'));
    const accessibleLabel = text(graphSourceField(rawValue, 'accessibleLabel'));
    const description = text(graphSourceField(rawValue, 'description'));
    const fields = { id, ...(label === undefined ? {} : { label }), ...(accessibleLabel === undefined ? {} : { accessibleLabel }), ...(description === undefined ? {} : { description }) };
    const value: GraphSourceValue = kind === 'node' ? Object.freeze({ kind, value: Object.freeze({ ...fields,
      type: text(graphSourceField(rawValue, 'type')), communityId: text(graphSourceField(rawValue, 'communityId')),
    }) }) : Object.freeze({ kind, value: Object.freeze({ ...fields,
      source: text(graphSourceField(rawValue, 'source'), true)!, target: text(graphSourceField(rawValue, 'target'), true)!,
    }) });
    rows.push(Object.freeze({ key, order, value }));
  }
  return Object.freeze(rows);
}
function graphSourceSummary(raw: unknown): LyraGraphSourceSummary {
  return Object.freeze({ nodes: sourceCount(graphSourceField(raw, 'nodes')), edges: sourceCount(graphSourceField(raw, 'edges')) });
}

export type LyraGraphLayout = 'force' | 'layered';

const GRAPH_LAYOUT = literalSetConverter<LyraGraphLayout>(
  ['force', 'layered'],
  'force'
);
const GRAPH_VIEW = literalSetConverter<LyraGraphView>(['2d', '3d', 'list'], '2d');
export type LyraGraphRenderer = 'svg' | 'canvas';
export type LyraGraphSelectionMode = 'none' | 'single' | 'multiple';
export type LyraGraphPickKind = 'node' | 'link';
/** See `nodeLabels`'s own doc for the per-renderer default when unset. */
export type LyraGraphNodeLabelsMode = 'always' | 'zoom' | 'none';

/** See `fitTo`'s own doc. `'none'` keeps the numeric `width`/`height` as the drawing space;
 *  `'container'` measures the host's own content box instead. */
export type LyraGraphFit = 'none' | 'container';
const GRAPH_RENDERER = literalSetConverter<LyraGraphRenderer>(['svg', 'canvas'], 'svg');
const GRAPH_SELECTION_MODE = literalSetConverter<LyraGraphSelectionMode>(['none', 'single', 'multiple'], 'none');
const GRAPH_FIT = literalSetConverter<LyraGraphFit>(['none', 'container'], 'none');
const GRAPH_NODE_LABELS = optionalLiteralSetConverter<LyraGraphNodeLabelsMode>(['always', 'zoom', 'none']);

type BrowserWindow = Window & typeof globalThis;

export type { LyraScoreThresholds } from '../../../internal/score-tiers.js';

// `interface ... extends` heritage clauses only accept an identifier/qualified-name
// (not an inline `import('...').X` type query), so the lazy d3-force types are routed
// through these local, non-exported aliases instead of a top-level `import type`. Since
// SimNode/SimLink are themselves never exported (module-private, elided from the emitted
// .d.ts entirely), this indirection doesn't reintroduce the barrel leak the inline
// `import()` idiom elsewhere in this file exists to avoid.
interface SimNode extends LyraGraphNode, D3SimulationNodeDatum {}
type SimLink = Omit<LyraGraphEdge, 'source' | 'target'> &
  D3SimulationLinkDatum<SimNode> & {
    /** `true` when `target` couldn't be resolved to a real node -- `target` is then a synthetic,
     *  non-simulated position (kept in sync with `source` every tick), rendered as a short dead-end
     *  stub instead of a real edge, and excluded from `forceLink`'s own simulation input. */
    dangling?: boolean;
  };

type GraphItemIdentity =
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string }
  | { kind: 'community'; id: string };

const STUB_OFFSET_PX = 14; // matches the length of a typical broken-link stub in comparable UIs
const EDGE_LABEL_OFFSET_PX = 4; // perpendicular offset from the segment midpoint, in world px
const DEFAULT_EDGE_LABEL_FONT_PX = 10; // used when --lr-font-size-2xs carries no resolvable length
const EDGE_LABEL_LENGTH_GATE_RATIO = 0.85; // label hides when its measured width exceeds this * edge length
const EDGE_LABEL_WIDTH_CACHE_MAX = 512; // distinct measured label texts kept before the oldest entry is evicted
const EXPAND_KEY_INTERVAL_MS = 500; // window for a double-Enter/Space to count as a double-activate
const FOCUS_HALO_PADDING = 6; // world px added to the node's own radius for the halo ring
const HULL_PADDING = 24; // world px; CSS mirrors this via stroke-width: 2 * --lr-size-24px
const NODE_LABEL_MIN_ZOOM = 0.5; // nodeLabels === 'zoom' declutter (both renderers) -- node labels draw only at/above this scale
// WebKit does not pointer-hit-test a mathematically zero-length SVG line. A sub-pixel segment
// preserves the circular target created by the round, zoom-compensated 24px stroke in every engine.
const NODE_HIT_SEGMENT_HALF = 0.5;

/** Admits only own data-string values from controlled graph rows. This keeps malformed runtime
 * input out of rendered text without evaluating an accessor or coercing an arbitrary object. */

/**
 * Tiny deterministic PRNG (mulberry32, public-domain) used only when `seed`
 * is set, so a node's initial x/y is reproducible instead of whatever
 * forceSimulation() would otherwise randomize it to. This is the whole
 * algorithm — not worth a dependency for.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derives a per-node mulberry32 seed from the component's `seed` and the
 * node's **id** — hashing by id (a simple FNV-1a-style mix), not by the
 * node's index in `nodes`, is what keeps a seeded layout reproducible no
 * matter how a caller orders/reorders the `nodes` array between renders.
 */
function hashNodeSeed(seed: number, id: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

const MIN_RADIUS = 6;
const MAX_RADIUS = 24;

function sanitizeNodeColor(color: string | undefined): string | undefined {
  return sanitizeCssColor(color);
}

function normalizeLinkDash(dash: unknown): string | undefined {
  return admittedLinkDash(dash)?.join(' ');
}

/** Assigns a typed node with no explicit color a slot from the ordered categorical fallback
 *  palette, cycling every 8 entries (`--lr-graph-cat-1`…`--lr-graph-cat-8`). `index` is the
 *  type's position among label-bearing `nodeTypes` entries, not the node's own index in `nodes`. */
function categoricalPaletteColor(index: number): string {
  return `var(--lr-graph-cat-${(index % 8) + 1})`;
}

/** A square, centered on the origin, side ~= 1.772 * r (area-matched to the circle of radius r). */
function squarePath(r: number): string {
  const s = shapeHalfSide(r);
  return `M ${-s} ${-s} L ${s} ${-s} L ${s} ${s} L ${-s} ${s} Z`;
}

/** The same square as `squarePath()`, rotated 45 degrees: same side length, vertices at the
 *  half-diagonal distance (s * sqrt(2)) along each axis instead of the square's own corners. */
function diamondPath(r: number): string {
  const d = shapeHalfSide(r) * Math.SQRT2;
  return `M 0 ${-d} L ${d} 0 L 0 ${d} L ${-d} 0 Z`;
}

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

const identitySets = new WeakMap<readonly string[], ReadonlySet<string>>();

/** A controlled id list as a Set, built once per list: every drawn item asks for membership. */
function identitySet(values: readonly string[]): ReadonlySet<string> {
  const ids = canonicalIdentityList(values);
  let set = identitySets.get(ids);
  if (!set) identitySets.set(ids, (set = new Set(ids)));
  return set;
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
  private sourceEpoch = 0;
  private sourceNavigation = 0;
  private sourceSyncing = false;
  private sourceInputs?: readonly unknown[];
  private sourcePageInputs?: readonly unknown[];
  private sourceBindingError?: unknown;
  private sourceFailureInputs?: readonly unknown[];
  private sourceQuery: LyraGraphSourceQuery = EMPTY_SOURCE_QUERY;
  private sourceCenter: string | null = null;
  private sourceKeys: readonly string[] = [];
  private sourceModel?: NormalizedGraphModel;
  private sourceModelScene?: GraphSourceController['state']['scene'];
  private sourceMissing = false;
  private sourceRovingKey?: string;
  private sourceRestoreFocus: ComposedFocusRepairSnapshot | null = null;
  private sourceRestorePager = false;
  private sourcePagePromise: Promise<boolean> = Promise.resolve(false);
  // oxlint-disable-next-line no-unused-private-class-members -- read by name through changed.has('sourceModelVersion').
  @state() private sourceModelVersion = 0;
  private readonly sourceScene = new GraphSourceController(this, { onChange: () => { this.requestUpdate('sourceState', null); } });
  private readonly sourcePages = new SourcePageController<GraphSourceValue, LyraGraphSourceQuery, LyraGraphSourceSummary>(this, {
    normalizeRecord: record => record as GraphSourceRecord,
    normalizeSummary: value => graphSourceSummary(value),
    validateMetadata: (result, query) => {
      const count = result.summary[query.kind];
      if (result.total > count || (!query.search && query.centerKey === null && !query.nodeTypes.length && result.total !== count) ||
        result.rows.some(row => row.value.kind !== (query.kind === 'nodes' ? 'node' : 'edge'))) throw new TypeError('Invalid global graph count or kind');
      this.assertSourceTotals(result.summary);
    },
    onChange: () => { this.requestUpdate('sourceState', null); },
  });

  private compositionPublished?: readonly unknown[];
  private readonly sourceComposition = new GraphSourceCompositionController(this, () => {
    const profile = this.sourceComposition.profile;
    if (profile) this.setSourceQuery({ ...EMPTY_SOURCE_QUERY, search: profile.search, nodeTypes: profile.nodeTypes });
    this.requestUpdate('sourceState', null);
  }, async keys => {
    if (!this.sourceMode || this.sourceComposition.profile?.empty) return undefined;
    const profile = this.sourceComposition.profile, currentSource = this.sourceAuthority();
    const current = () => currentSource() && this.sourceComposition.profile === profile;
    const records = await resolveSourceSelection(this.sourcePages, keys);
    return records && current() ? Object.freeze({ records, current }) : undefined;
  }, async key => {
    if (!this.sourceMode || this.sourceComposition.profile?.empty) return undefined;
    const source = this.graphSource, epoch = this.sourceEpoch, profile = this.sourceComposition.profile;
    this.sourceNavigation++;
    const current = this.sourceAuthority();
    if (this.sourceScene.state.pending || !this.sourceScene.state.scene?.nodes.some(node => node.key === key)) {
      if (!await this.ensureSourceScene(key, current) || !current()) return undefined;
    }
    if (this.sourceList) {
      if (!findSourceRow(this.renderRoot, key) && !await this.revealSourceRecord(key, false)) return undefined;
    } else if (!await this.focusSceneNode(key.slice(5), undefined, current)) return undefined;
    const finalCurrent = this.sourceAuthority();
    const accepted = () => finalCurrent() && this.graphSource === source && this.sourceEpoch === epoch && this.sourceComposition.profile === profile;
    return accepted() ? accepted : undefined;
  });

  private publishSourceComposition(): void {
    const profile = this.sourceComposition.profile;
    if (!profile || !this.sourceMode) return;
    const state = this.sourcePages.state;
    const signature = [profile, state, this.sourceQuery, this.sourcePage, this.sourceEpoch, this.sourceBindingError];
    if (this.compositionPublished && signature.every((value, index) => value === this.compositionPublished![index])) return;
    this.compositionPublished = signature;
    const currentSource = this.sourceAuthority();
    const current = () => currentSource() && this.sourceComposition.profile === profile && this.sourcePages.state === state;
    const pageSize = normalizeSourcePageSize(this.sourcePageSize);
    if (current()) profile.accepted(Object.freeze({ query: this.sourceQuery, page: normalizeSourcePage(this.sourcePage, pageSize),
      pageSize, total: this.sourceTotal, current }));
  }

  /** Full host-owned graph. Node keys are node:<id>; edge keys are edge:<id> with explicit edge IDs.
   * Takes precedence over nodes/edges; undefined restores legacy arrays. Reassign even the same
   * source or call requestUpdate() to refresh. Records are paged globally; diagrams retain at
   * most 500 nodes and 1,000 edges, with up to 32 reserved active/focused keys. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get graphSource(): GraphSource | undefined { return this._graphSource; }
  set graphSource(value: GraphSource | undefined) {
    const previous = this._graphSource;
    this.sourceRestoreFocus = null;
    this._graphSource = value; this.sourceEpoch++; this.sourceNavigation++;
    this.requestUpdate('graphSource', previous);
  }
  /** Zero-based global records page. Applies only with graphSource. */
  @property({ converter: blankNumberConverter(0), attribute: 'source-page' }) sourcePage = 0;
  /** Records per source page, normalized to 1..500. Changing size resets sourcePage to zero. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' }) sourcePageSize = 100;
  /** Exact total for the active node/edge query, or null before a successful current response. */
  get sourceTotal(): number | null { if (this.sourceMode && this.sourceComposition.profile?.empty) return 0; return this.sourceMode && !this.sourceBindingError ? this.sourcePages.state.result?.total ?? null : null; }
  private get sourceMode(): boolean { return this.graphSource !== undefined; }
  private get sourceList(): boolean { return this.sourceMode && this.view === 'list'; }
  private get sourceRows(): readonly GraphSourceRecord[] { return this.sourceBindingError ? [] : this.sourcePages.state.result?.rows ?? []; }
  private get sourceDiagramBlocked(): boolean { return this.sourceMode && (!!this.sourceBindingError || !this.sourceScene.state.scene); }

  private paintGraph(): void { this.requestUpdate('sourcePaint', null); }

  private assertSourceTotals(summary: LyraGraphSourceSummary): void {
    const scene = this.sourceScene.state.scene;
    if (scene && (scene.total.nodes !== summary.nodes || scene.total.edges !== summary.edges)) throw new TypeError('Inconsistent graph totals');
  }

  private syncGraphSource(): void {
    if (!this.sourcePages || !this.sourceScene || this.sourceSyncing) return;
    this.sourceSyncing = true;
    const epoch = this.sourceEpoch;
    try {
      if (!this.sourceMode || this.sourceComposition.profile?.empty) {
        if (this.sourceInputs || this.sourceBindingError !== undefined || this.sourceFailureInputs) {
          this.sourcePages.bind(undefined); this.sourceScene.bind(undefined);
          this.sourceInputs = undefined; this.sourcePageInputs = undefined; this.sourceModel = undefined;
          this.sourceModelScene = undefined; this.sourceBindingError = undefined; this.sourceFailureInputs = undefined; this.sourceModelVersion++;
          this.lastPositionById.clear();
        }
        return;
      }
      const source = this.graphSource!;
      const locale = this.effectiveLocale;
      const failureInputs = [source, epoch, locale];
      if (this.sourceBindingError !== undefined && this.sourceFailureInputs &&
        failureInputs.every((value, index) => value === this.sourceFailureInputs![index])) return;
      if (!source || typeof source !== 'object') throw new TypeError('Invalid graph source');
      const revision = sourceRevision(source.revision);
      const records = source.records;
      if (!records || sourceRevision(records.revision) !== revision) throw new TypeError('Invalid graph records source');
      if (epoch !== this.sourceEpoch || source !== this.graphSource) return;
      const inputs = [source, revision, records, epoch, locale];
      const rebound = !this.sourceInputs || inputs.some((value, index) => value !== this.sourceInputs![index]);
      if (rebound) {
        this.sourceNavigation++; this.cancelCameraTween(); this.simulation?.stop();
        this.sourceBindingError = undefined; this.sourceFailureInputs = undefined; this.sourceMissing = false; this.sourcePageInputs = undefined;
        const current = () => this.sourceEpoch === epoch && this.graphSource === source && source.revision === revision && source.records === records && records.revision === revision;
        const check = () => { if (!current()) throw new Error('Graph source revoked'); };
        const wrapped: GraphSource['records'] = {
          revision,
          query: async request => {
            const raw = await records.query(request); check();
            if (graphSourceField(raw, 'groups') !== undefined || graphSourceField(raw, 'tags') !== undefined) throw new TypeError('Unexpected graph metadata');
            const rows = graphSourceRows(graphSourceField(raw, 'rows'), request.pageSize);
            const result = { rows, total: sourceCount(graphSourceField(raw, 'total')), summary: graphSourceSummary(graphSourceField(raw, 'summary')) };
            check(); return result;
          },
          lookup: async (keys, context) => {
            if (keys.length > 32) throw new RangeError('Graph reservation limit exceeded');
            const raw = await records.lookup(keys, context); check();
            const rows = graphSourceRows(raw, keys.length); check(); return rows;
          },
          locate: async (key, query, context) => { const result = await records.locate(key, query, context); check(); return result; },
        };
        const bound = this.sourceScene.bind({ source, epoch, locale });
        if (epoch !== this.sourceEpoch || source !== this.graphSource) return;
        // A refused binding is a binding failure: the catch below retires the previous source's
        // pages and records the failure inputs, so later updates neither show stale rows nor retry.
        if (!bound) throw this.sourceScene.state.error ?? new TypeError('Invalid graph source');
        this.sourcePages.bind({ source: wrapped, revision, epoch, locale });
        if (epoch !== this.sourceEpoch || source !== this.graphSource) return;
        this.sourceInputs = inputs;
        this.lastPositionById.clear(); this.sourceModel = undefined; this.sourceModelScene = undefined; this.sourceModelVersion++;
        if (this.view !== 'list') void this.sourceScene.request({ mode: 'neighborhood', centerKey: this.sourceCenter, bounds: null, includeKeys: this.sourceKeys });
      }
      const size = normalizeSourcePageSize(this.sourcePageSize);
      let page = normalizeSourcePage(this.sourcePage, size);
      if (this.sourcePageInputs && this.sourcePageInputs[1] !== size) { page = 0; this.sourcePage = 0; }
      const pageInputs = [page, size, this.sourceQuery];
      if (!this.sourcePageInputs || pageInputs.some((value, index) => value !== this.sourcePageInputs![index])) {
        this.sourcePageInputs = pageInputs; this.sourceMissing = false;
        this.sourcePagePromise = this.sourcePages.request(this.sourceQuery, page, size);
      }
    } catch (error) {
      if (epoch === this.sourceEpoch) {
        this.sourcePages.bind(undefined); this.sourceScene.bind(undefined);
        if (epoch === this.sourceEpoch) {
          this.sourceBindingError = error;
          this.sourceFailureInputs = [this.graphSource, epoch, this.effectiveLocale];
          this.sourceInputs = undefined;
          this.requestUpdate('sourceState', null);
        }
      }
    } finally {
      this.sourceSyncing = false;
      if (epoch !== this.sourceEpoch) queueMicrotask(() => { if (this.isConnected) this.requestUpdate('sourceState', null); });
    }
  }

  private sourceAuthority(): () => boolean {
    const source = this.graphSource, epoch = this.sourceEpoch, owner = this.ownerDocument, navigation = this.sourceNavigation;
    // A throwing provider revision is a binding failure syncGraphSource() already reports; it
    // revokes authority instead of escaping from render or an async continuation.
    const unreadable = Symbol('unreadable');
    const readRevision = (): unknown => {
      try { return source?.revision; } catch { return unreadable; }
    };
    const revision = readRevision();
    if (revision === unreadable) return () => false;
    // The revision is read first: a provider getter may itself replace graphSource.
    return () => readRevision() === revision && this.isConnected && this.ownerDocument === owner &&
      this.graphSource === source && this.sourceEpoch === epoch && this.sourceNavigation === navigation;
  }

  /** A navigator action button unmounts with the query it changes; the next settled page moves
   *  focus that was lost with it to the first row or the navigator (see updated()). */
  private captureSourceActionFocus(): void {
    const navigator = this.shadowRoot?.querySelector<HTMLElement>('[part="source-navigator"]');
    this.sourceRestoreFocus = navigator ? captureComposedFocusRepair(navigator, navigator) : null;
    this.sourceRestorePager = false; this.sourceRestoreOnlyIfLost = true;
  }
  private sourceRestoreOnlyIfLost = false;

  private setSourceQuery(query: LyraGraphSourceQuery): void {
    this.sourceNavigation++; this.sourceQuery = Object.freeze({ ...query, nodeTypes: Object.freeze([...query.nodeTypes]) });
    this.sourceSyncing = true; this.sourcePage = 0; this.sourceSyncing = false;
    this.sourcePageInputs = undefined; this.syncGraphSource(); this.requestUpdate('sourceState', null);
  }

  /** Reveal and focus a canonical node:<id> or edge:<id> row in the global navigator. Clears
   * query filters, uses provider locate, and never selects or activates the record. */
  async revealSourceKey(key: string): Promise<boolean> { return this.revealSourceRecord(key, true); }

  private async revealSourceRecord(key: string, focus: boolean): Promise<boolean> {
    if (!this.sourceMode || typeof key !== 'string' || key.length > 65_536 || !/^(node|edge):.+/s.test(key)) return false;
    this.setSourceQuery({ ...EMPTY_SOURCE_QUERY, kind: key.startsWith('node:') ? 'nodes' : 'edges' });
    const current = this.sourceAuthority();
    await this.sourcePagePromise;
    if (!current()) return false;
    const index = await this.sourcePages.locate(key);
    if (!current()) return false;
    if (index === null) { this.sourceMissing = true; this.requestUpdate('sourceState', null); return false; }
    this.sourceSyncing = true;
    this.sourcePage = sourcePageOfRecord(index, this.sourcePageSize);
    this.sourceSyncing = false;
    this.syncGraphSource(); await this.sourcePagePromise;
    if (!current()) return false;
    this.sourceRovingKey = key; this.sourceRestoreFocus = null; this.requestUpdate('sourceState', null);
    await this.updateComplete;
    if (!current()) return false;
    const target = findSourceRow<HTMLButtonElement>(this.renderRoot, key);
    if (!target) return false;
    revealWithinScrollParent(target, { block: 'nearest' });
    if (!current()) return false;
    if (!focus) return true;
    target.focus({ preventScroll: true });
    return current() && shadowFocusTarget(this) === target;
  }

  private async ensureSourceScene(key: string, current: () => boolean): Promise<GraphSourceRecord | undefined> {
    const records = await resolveSourceSelection(this.sourcePages, [key]);
    if (!current() || !records) return undefined;
    const record = records.find(row => row.key === key);
    if (!record) { this.sourceMissing = true; this.requestUpdate('sourceState', null); return undefined; }
    const keys = new Set<string>([key]);
    if (record.value.kind === 'edge') {
      keys.add(`node:${record.value.value.source}`); keys.add(`node:${record.value.value.target}`);
      this.sourceCenter = `node:${record.value.value.source}`;
    } else this.sourceCenter = key;
    for (const id of canonicalIdentityList(this.selectedNodeIds)) { if (keys.size === 32) break; keys.add(`node:${id}`); }
    for (const id of canonicalIdentityList(this.selectedEdgeIds)) { if (keys.size === 32) break; keys.add(`edge:${id}`); }
    this.sourceKeys = Object.freeze([...keys]);
    const accepted = await this.sourceScene.request({ mode: 'neighborhood', centerKey: this.sourceCenter, bounds: null, includeKeys: this.sourceKeys });
    if (!accepted || !current()) return undefined;
    const scene = this.sourceScene.state.scene!;
    if (!(record.value.kind === 'node' ? scene.nodes : scene.edges).some(item => item.key === key)) return undefined;
    this.requestUpdate('sourceState', null);
    await this.updateComplete;
    return current() ? record : undefined;
  }

  private async activateSourceRecord(record: GraphSourceRecord, event: MouseEvent | KeyboardEvent): Promise<void> {
    if (!this.sourceRows.includes(record) || this.sourcePages.state.pending || this.sourceBindingError) return;
    this.sourceNavigation++; const current = this.sourceAuthority();
    const nodes = this.selectedNodeIds, edges = this.selectedEdgeIds;
    const toggle = event.ctrlKey || event.metaKey;
    const accepted = await this.ensureSourceScene(record.key, current);
    if (!accepted || !current() || nodes !== this.selectedNodeIds || edges !== this.selectedEdgeIds) return;
    if (accepted.value.kind === 'node') {
      const value = accepted.value.value;
      const position = this.sourceScene.state.scene?.nodes.find(node => node.key === record.key)?.value.position ?? { x: 0, y: 0, z: 0 };
      this.emit('lr-node-activate', { nodeId: value.id, ...position });
      if (current() && nodes === this.selectedNodeIds && edges === this.selectedEdgeIds) this.emitSelectionIntent('node', value.id, toggle);
    } else {
      const value = accepted.value.value;
      this.emit('lr-edge-activate', { sourceNodeId: value.source, targetNodeId: value.target, edgeId: value.id });
      if (current() && nodes === this.selectedNodeIds && edges === this.selectedEdgeIds) this.emitSelectionIntent('link', value.id, toggle);
    }
  }

  private onSourceRowKey(event: KeyboardEvent): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const rows = [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[data-source-key]')];
    const index = rows.indexOf(event.currentTarget as HTMLButtonElement);
    const next = resolveListMove(event.key, {
      current: index, count: rows.length, direction: this.effectiveDirection, orientation: 'both',
      wrap: false, clamp: true, isAvailable: candidate => isRovingTargetAvailable(rows[candidate]!),
    });
    if (next === null) return;
    event.preventDefault();
    const target = rows[next]!;
    this.sourceRovingKey = target.dataset['sourceKey'];
    this.requestUpdate('sourceState', null);
    target.focus();
  }

  private renderDataList(): TemplateResult {
    const dataCount =
      this.simNodes.length + this.simLinks.length + this.visibleCommunities().length;
    const shownCount = Math.min(dataCount, 200);
    const dataItems = Array.from({ length: shownCount }, (_, i) => {
      if (i < this.simNodes.length)
        return this.localize('graphNode', undefined, {
          label: this.nodeTooltipText(this.simNodes[i]!),
        });
      if (i < this.simNodes.length + this.simLinks.length)
        return this.linkTooltipText(this.simLinks[i - this.simNodes.length]!);
      return this.graphItemText(
        this.communityIndexBase() + i - this.simNodes.length - this.simLinks.length
      );
    });
    return html`<ul
        part="data-list"
        class="sr-only"
        aria-label=${this.localize('graphDataList')}
        >${dataItems.map((text) => html`<li>${text}</li>`)}</ul
      >${dataCount > shownCount ? html`<p class="sr-only" role="note">${this.localize('graphDataListLimit', undefined, {
        shown: getNumberFormat(this.effectiveLocale).format(shownCount),
        total: getNumberFormat(this.effectiveLocale).format(dataCount),
      })}</p>` : nothing}`;
  }

  private renderSourceNavigator(): TemplateResult {
    const state = this.sourcePages.state;
    const current = this.sourceAuthority();
    const bindingError = this.sourceBindingError;
    const currentPage = () => current() && this.sourcePages.state === state && this.sourceBindingError === bindingError;
    const failed = !!this.sourceBindingError || !!state.error || !!state.selectionError;
    const rows = this.sourceRows;
    const active = rows.some(row => row.key === this.sourceRovingKey) ? this.sourceRovingKey : rows[0]?.key;
    const summary = state.result?.summary;
    const scene = this.sourceScene.state.scene;
    const format = (value: number) => getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(value);
    const countText = summary ? graphSourceCountText((key, values) => this.localize(key, undefined, values), format, summary,
      scene ? { coverage: scene.coverage, shown: { nodes: scene.nodes.length, edges: scene.edges.length } } : undefined) : undefined;
    const stop = (event: Event) => event.stopPropagation();
    return html`<section part="source-navigator" aria-label=${this.localize('graphSourceRecords')} aria-busy=${state.pending ? 'true' : 'false'} tabindex="-1" @input=${stop}
      ><div class="source-toolbar"
        ><select part="source-kind" data-source-kind aria-label=${this.localize('graphSourceRecords')} .value=${this.sourceQuery.kind} @change=${(event: Event) => this.setSourceQuery({ ...this.sourceQuery, kind: (event.target as HTMLSelectElement).value === 'edges' ? 'edges' : 'nodes' })}
          ><option value="nodes">${this.localize('graphSourceNodes')}</option><option value="edges">${this.localize('graphSourceEdges')}</option
        ></select
        >${this.sourceComposition.profile ? nothing : html`<span class="source-search">${renderNativeSearch({
          host: this, part: 'source-search', value: this.sourceQuery.search, label: this.localize('search'),
          placeholder: '', clearLabel: this.localize('clear'), autocomplete: 'off', spellcheck: false, autocorrect: 'off',
          onValue: search => this.setSourceQuery({ ...this.sourceQuery, search: search.slice(0, 65_536) }),
        })}</span>`}${this.sourceQuery.centerKey ? html`<button type="button" part="source-action" @click=${() => { this.captureSourceActionFocus(); this.setSourceQuery({ ...this.sourceQuery, centerKey: null, direction: 'both' }); }}>${this.localize('graphSourceAllRecords')}</button
          ><select part="source-direction" aria-label=${this.localize('graphSourceDirection')} .value=${this.sourceQuery.direction} @change=${(event: Event) => { const value = (event.target as HTMLSelectElement).value; this.setSourceQuery({ ...this.sourceQuery, direction: value === 'in' || value === 'out' ? value : 'both' }); }}
            ><option value="both">${this.localize('graphSourceBothDirections')}</option><option value="in">${this.localize('neighborDirectionIn')}</option><option value="out">${this.localize('neighborDirectionOut')}</option
          ></select>` : nothing}</div
      >${countText ? html`<p part="source-coverage">${countText}</p>` : nothing}${failed || state.pending || this.sourceMissing ? html`<p part="source-status">${this.localize(failed ? 'graphSourceRecordsError' : state.pending ? 'loading' : 'graphSourceRecordMissing')}</p>` : nothing}${failed ? html`<button type="button" part="source-action" @click=${() => { if (currentPage()) { this.captureSourceActionFocus(); this.requestUpdate(); } }}>${this.localize('retry')}</button>` : nothing}${!failed && !state.pending ? html`<ul class="source-rows">${rows.length ? rows.map(record => {
        const value = record.value.value;
        const label = value.accessibleLabel || value.label || value.id;
        const selected = this.isSelected(record.value.kind === 'node' ? 'node' : 'link', value.id);
        return html`<li><button type="button" part=${`source-row${active === record.key ? ' source-row-active' : ''}`} data-source-key=${record.key}
          tabindex=${active === record.key ? '0' : '-1'} aria-pressed=${this.selectionMode === 'none' ? nothing : selected ? 'true' : 'false'}
          @focus=${() => { queueMicrotask(() => { if (currentPage() && this.sourceRovingKey !== record.key && this.renderRoot.querySelector('[data-source-key]:focus')?.getAttribute('data-source-key') === record.key) { this.sourceRovingKey = record.key; this.requestUpdate('sourceState', null); } }); }}
          @keydown=${(event: KeyboardEvent) => { if (currentPage()) this.onSourceRowKey(event); }}
          @click=${(event: MouseEvent) => this.activateSourceRecord(record, event)}>${label}</button
          >${record.value.kind === 'node' ? html`<button type="button" part="source-incident" tabindex=${active === record.key ? '0' : '-1'} data-source-incident=${record.key} aria-label=${this.localize('graphSourceIncidentEdges', undefined, { label })}
            @click=${() => {
              if (currentPage() && !state.pending && !bindingError && this.sourceRows.includes(record)) {
                this.captureSourceActionFocus();
                this.setSourceQuery({ ...EMPTY_SOURCE_QUERY, kind: 'edges', centerKey: record.key });
              }
            }}>${this.localize('graphSourceIncidentEdges', undefined, { label })}</button>` : nothing}</li>`;
      }) : html`<li>${this.localize('noData')}</li>`}</ul>` : nothing}<lr-pagination format="compact" with-edges .page=${displayedSourcePage(this.sourcePage)}
        .pageSize=${normalizeSourcePageSize(this.sourcePageSize)} .total=${this.sourceTotal ?? -1} .disabled=${failed || state.pending || this.sourceTotal === null}
        .strings=${this.strings} @lr-page-change=${(event: CustomEvent<{ page: number }>) => { event.stopPropagation(); this.sourcePage = event.detail.page - 1; }}
        @lr-before-page-change=${stop} @lr-activate=${stop} @focus=${stop} @blur=${stop}></lr-pagination></section>`;
  }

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
  private normalizedGraphModel?: NormalizedGraphModel;
  private normalizedGraphSources?: readonly [
    readonly LyraGraphNode[],
    readonly LyraGraphEdge[],
    readonly LyraNodeTypeStyle[],
    readonly LyraGraphCommunity[]
  ];

  /** A single cached projection keeps every graph consumer on the same deterministic identity
   * policy without rescanning the bounded public snapshots on every lookup or render branch. */
  private get graphModel(): NormalizedGraphModel {
    if (this.sourceMode) {
      if (!this.sourceModel) {
        const scene = this.sourceBindingError ? undefined : this.sourceScene.state.scene;
        const nodes = Object.freeze(scene?.nodes.map(entry => entry.value) ?? []);
        const ids = new Set(nodes.map(node => node.id));
        // Styles and communities follow the same first-wins identity policy as the local model.
        const { nodeTypes, communities } = normalizeGraphModel([], [], this.nodeTypes, this.communities);
        this.sourceModel = Object.freeze({ nodes, links: Object.freeze(scene?.edges.map(entry => entry.value) ?? []), nodeTypes,
          communities: Object.freeze(communities.map(community => Object.freeze({ ...community, memberIds: Object.freeze(community.memberIds.filter(id => ids.has(id))) }))) });
      }
      return this.sourceModel;
    }
    const sources = this.normalizedGraphSources;
    if (
      !sources ||
      sources[0] !== this.nodes ||
      sources[1] !== this.edges ||
      sources[2] !== this.nodeTypes ||
      sources[3] !== this.communities
    ) {
      this.normalizedGraphSources = [
        this.nodes,
        this.edges,
        this.nodeTypes,
        this.communities,
      ];
      this.normalizedGraphModel = normalizeGraphModel(
        this.nodes,
        this.edges,
        this.nodeTypes,
        this.communities
      );
    }
    return this.normalizedGraphModel!;
  }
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
    // retryEngine() repaints through paintGraph(), a keyed state change. A bare requestUpdate()
    // would be an explicit refresh that re-queries an authoritative graphSource.
    if (this.isConnected && this.view !== '2d') this.spatial?.retryEngine();
  }
  private _graphColumns?: LyraGraphColumns;
  private engineColumns?: GraphEngineColumns;
  private engineColumnsInvalid = false;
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
    this._graphColumns = value; this.engineColumns = undefined; this.engineColumnsInvalid = false;
    if (value !== undefined) { const result = admitGraphEngineColumns(value); if (result.ok) this.engineColumns = result.value; else this.engineColumnsInvalid = true; }
    this.requestUpdate('graphColumns', old);
  }
  /** Columns that cannot render here (invalid, or in the 2D view) show the error part instead. */
  private get graphColumnsBlocked(): boolean {
    return !this.sourceMode && this.graphColumns !== undefined && (this.engineColumnsInvalid || this.view === '2d');
  }
  private graphColumnsAnnounced?: LyraGraphColumns;
  /** Announces each newly blocked columns value once, whichever input (columns, view, source)
   *  made it blocked, after the update that renders the error part. */
  private announceBlockedColumns(): void {
    const value = this.graphColumns;
    if (!this.graphColumnsBlocked) { this.graphColumnsAnnounced = undefined; return; }
    if (this.graphColumnsAnnounced === value) return;
    this.graphColumnsAnnounced = value;
    this.scheduleAfterUpdate(() => {
      if (this.isConnected && this.graphColumns === value && this.graphColumnsBlocked)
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
  private builtinCamera?: LyraGraphCamera;
  /** Optional spatial camera input, defensively copied. Angles are radians; distance and target
   * use graph units. Gestures update internal state and emit lr-camera-change, not this input.
   * Omission fits the initial spatial scene. Invalid numeric fields use a safe default.
   * WebGL camera distance has an independent range up to Float32 maximum / 8; camera targets
   * remain within ±10,000,000 graph units. The builtin renderer retains its existing limits. */
  @property({ attribute: false })
  get camera(): LyraGraphCamera | undefined { return this.engine === 'webgl' ? this._camera : this.builtinCamera; }
  set camera(value: LyraGraphCamera | undefined) {
    const old = this._camera;
    this._camera = value == null ? undefined : graphWebglCamera(value, {
      yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 },
    });
    this.builtinCamera = value == null ? undefined : normalizeGraphCamera(value, { yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } });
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
  /** Draws each resolved (non-dangling) edge's `label` as visible SVG text at the segment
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

  private readonly arrowMarkerId = nextId('graph-arrow');

  /** True until the lazy-loaded d3 peer dependencies have settled (success or failure). */
  @state() private loading = true;

  /**
   * True once the optional `d3` peer failed to load (not installed) -- `render()` fails closed
   * into a visible `part="error"` and announces the transition through the document-level sink.
   */
  @state() private loadFailed = false;

  // Overridable instance field (not a direct `loadD3()` call site) purely so tests can inject a
  // stubbed loader before the element ever connects -- matches map/docx-viewer's own
  // `loadLibrary` field/rationale exactly.
  private loadLibrary: () => Promise<D3Modules | null> = loadD3;
  private libraryLoad?: Promise<void>;
  private deferredCamera?: (ready: boolean) => void;

  private finishDeferredCamera(ready: boolean): void {
    const resume = this.deferredCamera;
    this.deferredCamera = undefined;
    if (resume) {
      this.syncHostResizeObserver();
      resume(ready);
    }
  }

  private cameraNeedsLayout(): boolean {
    return !this.hasUpdated || this.loading || !this.clientWidth || !this.clientHeight;
  }

  private resumeMeasuredCamera(): void {
    if (this.deferredCamera && !this.cameraNeedsLayout()) this.finishDeferredCamera(true);
  }

  // Invalidates a lazy-load callback when this element disconnects/reconnects. A stale callback
  // must not rebuild a freshly reconnected graph from the previous mount's lifecycle.
  private loadGeneration = 0;

  /** The host's own content box, in whole CSS pixels, as last measured under
   *  `fitTo === 'container'`; `null` before any usable measurement (and whenever `fitTo` leaves
   *  `'container'`, so a later opt-in re-measures instead of reusing a stale box). Reactive
   *  because the SVG `viewBox` renders straight from it. */
  @state() private containerSize: { width: number; height: number } | null =
    null;
  @state() private simNodes: SimNode[] = [];
  @state() private simLinks: SimLink[] = [];
  /** `simNodes` by id: a rebuild replaces node objects, so gestures resolve the live one here. */
  private simNodeById = new Map<string, SimNode>();
  private danglingLinks: SimLink[] = [];
  /** Every node's last-known settled position, keyed by id, independent of current visibility --
   *  consulted by `rebuildSimulation()` (after the existing carried-over-position map) so a
   *  `hiddenTypes` toggle restores a node where it was instead of re-randomizing it. Pruned to ids
   *  present in `this.nodes` (not just currently-visible ones) on every rebuild. */
  private lastPositionById = new Map<string, { x: number; y: number }>();
  /** The `hiddenNodeCount` computed by the most recent `rebuildSimulation()` -- lets that method
   *  tell "nothing has ever been hidden" (never touch `graphLiveText`, so a consumer that never
   *  sets `hiddenTypes` gets no extra live-region output) apart from "a hide was just
   *  cleared" (still announce the resulting "0 of N" count). */
  private lastHiddenNodeCount = 0;
  /** One roving tab stop across all nodes and links; nodes are the initial entry order. */
  @state() private activeGraphItem = 0;
  @state() private graphLiveText = '';
  /** The shadow live text remains an inspection mirror of document-level announcements. */
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  /** Becomes true only after the first successful, non-loading graph render. This suppresses both
   *  the default first item and an initially configured hidden-node count. */
  private graphAnnouncementsReady = false;
  /** Focus repair scheduled by `willUpdate()` after a structural graph change. A numeric value
   *  targets the surviving flat graph-item index; `'base'` targets the now-empty renderer. */
  private pendingGraphItemFocus: number | 'base' | undefined;
  /** Gates the mount-time selection announcement in `willUpdate()` so a freshly-mounted graph
   *  never announces its own initial (default-`[]`) selection as though it were a live change --
   *  mirrors `<lr-branch-picker>`'s identical `isMounting` gate. */
  private isMounting = true;
  /** Host `aria-label` makes the host the one named graph owner. Remember an independently
   *  authored role so the default `group` role can be added/removed without overwriting it. */
  private authorRole: string | null = null;
  private syncingGraphHostRole = false;

  private simulation?: D3Simulation<SimNode, SimLink>;
  /** The live charge/link force objects, kept so chargeStrength/edgeDistance
   *  changes can retune them in place (see updated()) instead of requiring a
   *  full rebuildSimulation(). */
  private chargeForce?: D3ForceManyBody<SimNode>;
  private linkForce?: D3ForceLink<SimNode, SimLink>;
  private d3?: D3Modules;
  /** Reactive graph inputs consumed by Lit while detached need one connected pass to reach d3. */
  private detachedGraphChanges = new Map<PropertyKey, unknown>();
  /** The `<svg>` (or, in `renderer="canvas"` mode, the `<canvas>`) currently wired up with d3-zoom
   *  (guards a one-time bind per element). */
  private zoomedEl?: SVGSVGElement | HTMLCanvasElement;
  /** The pan/zoom `<g>`, cached alongside `zoomedEl` so the zoom handler can
   *  write the transform straight to the DOM (see applyInteractions()) instead
   *  of round-tripping through a Lit reactive property on every pan/zoom event. */
  private gEl?: SVGGElement;
  /** The live zoom behavior, kept so minZoom/maxZoom changes can retune its
   *  scaleExtent in place (see applyInteractions()) instead of requiring the
   *  `<svg>` to be rebound. */
  private zoomBehavior?: D3ZoomBehavior<
    SVGSVGElement | HTMLCanvasElement,
    unknown
  >;
  /** Node `<circle>`s already wired up with d3-drag; cleared on every simulation rebuild
   *  so DOM elements Lit reuses across a rebuild get rebound to their fresh datum. */
  private boundNodeEls = new WeakSet<Element>();
  /** Node/link/label DOM elements, index-aligned with simNodes/simLinks, cached
   *  once per structural rebuild and written to directly by onTick() — this is
   *  what lets ticks update positions without going through Lit's reactive
   *  simNodes/simLinks properties (see rebuildSimulation()'s doc comment). */
  private nodeEls: SVGElement[] = [];
  private nodeHitEls: SVGLineElement[] = [];
  private nodeLabelEls: (SVGTextElement | null)[] = [];
  private expandIndicatorEls: (SVGGElement | null)[] = [];
  /** Tracks the index/time of the last Enter/Space activation, for double-Enter expand detection
   *  (mirroring native dblclick semantics for keyboard users). */
  /** Keyed by node id: an index can name a different node after the graph changes between presses. */
  private lastKeyActivateNodeId: string | null = null;
  private lastKeyActivateTime = 0;
  private repairGraphItemFocus?: number;
  private graphFocusGeneration = 0;
  /** The last activated item and when: the second press of an expand gesture never deselects it. */
  private lastActivation?: { id: string; time: number };
  /** Declarative focus applies once per value, until that value is cleared. */
  private lastAppliedFocusNodeId: string | null = null;
  private focusHaloEl?: SVGCircleElement;
  private communityHullEls: SVGPathElement[] = [];
  private communityHullHitEls: SVGPathElement[] = [];
  private communityLabelEls: SVGTextElement[] = [];
  @query('[part="canvas"]') private canvasEl?: HTMLCanvasElement;
  private canvasCtx?: CanvasRenderingContext2D;
  /** Offscreen, same-size, same-camera-transform canvas used only for hit-testing (see
   *  `redrawPickCanvas()`/`hitTest()`) -- never attached to the DOM or painted to the screen. */
  private pickCanvas?: HTMLCanvasElement;
  private pickCtx?: CanvasRenderingContext2D | null;
  /** One `ResizeObserver` on the host, shared by its two consumers: `renderer="canvas"`'s
   *  backing-store invalidation and `fitTo="container"`'s box measurement. Named for the host it
   *  watches rather than either consumer, since it outlives a renderer switch whenever
   *  `fitTo === 'container'` still needs it. */
  private hostResizeObserver?: ResizeObserver;
  /** The document the live `hostResizeObserver` was created in -- lets `watchHostResize()` keep an
   *  already-correct instance instead of replacing it (and losing its pending measurement) on
   *  every call, while still rebuilding after an adoption into another realm. */
  private hostResizeObserverDocument?: Document;
  private stopCanvasDpr?: () => void;
  private readonly canvasDrawFrame = new OwnedFrame(this);
  /** Visibility gates canvas painting without scheduling a template update. */
  private visible = true;
  private intersectionObserver?: IntersectionObserver;
  /** Set when `scheduleCanvasDraw()` was asked to draw while off-screen -- consulted by the
   *  IntersectionObserver callback to catch up with exactly one draw once visible again, instead
   *  of either silently dropping the request or drawing every missed frame. */
  private canvasDrawPending = false;
  private pickDirty = true;
  private canvasCamera: CanvasCamera = { k: 1, x: 0, y: 0 };
  private canvasTooltipEl?: HTMLDivElement;
  /** Flat, index-aligned list matching `drawPickingScene()`'s own hulls-then-links-then-nodes pick
   *  order -- rebuilt by `redrawPickCanvas()` alongside the pick canvas itself, so a pick color's
   *  decoded index always maps back to the exact item it was drawn for. */
  private pickItems: (
    | {
        kind: 'hull';
        entry: { community: LyraGraphCommunity; members: SimNode[] };
      }
    | { kind: Extract<LyraGraphPickKind, 'link'>; link: SimLink }
    | { kind: Extract<LyraGraphPickKind, 'node'>; node: SimNode }
  )[] = [];
  private canvasDragNode?: SimNode;
  private canvasPointerId?: number;
  private readonly canvasDragFrame = new OwnedFrame(this);
  private pendingCanvasDrag?: { x: number; y: number };

  private canvasPointerDownAt?: { x: number; y: number };
  private canvasPointerDownId?: number;
  /** The latest hover pointer position awaiting a hit test -- `pointermove` can fire far more
   *  often than the display refreshes, and each hit test costs a bounding-rect read plus a
   *  pick-pixel readback, so hover resolution is coalesced to at most one per animation frame. */
  private pendingHover?: { x: number; y: number };
  private canvasHover?:
    | { kind: 'node'; id: string }
    | {
        kind: 'link';
        id: string;
        detail: LyraGraphEventMap['lr-edge-enter']['detail'];
      };
  private readonly hoverFrame = new OwnedFrame(this);
  /** The SVG node under the pointer: a rebuild that removes it still sends its `lr-node-leave`. */
  private svgHoverNodeId?: string;
  /** Cached world-space draw scene, reused for camera-only repaints (pan/zoom moves the camera,
   *  not the scene) -- building it costs a `getComputedStyle()` pass plus full per-node/per-link
   *  array rebuilds, so it's only invalidated (`markCanvasDirty()`) when data/selection/style
   *  state or node positions actually change. */
  private canvasScene?: CanvasScene;
  /** Whether `canvasScene` was built with edge labels included -- the zoom gate makes the scene
   *  camera-dependent at exactly two thresholds (`edgeLabelMinZoom`, `NODE_LABEL_MIN_ZOOM`),
   *  so a camera-only draw that crosses either must rebuild instead of reusing the cache. */
  private canvasSceneHasEdgeLabels = false;
  /** The in-flight animation frame of a camera tween (`focusNode()`/`fit()`), if any --
   *  canceled by a new tween request or a user pan/zoom gesture (see `applyInteractions()`'s zoom
   *  `'start'` handler). */
  private cameraTweenId?: number;
  private cameraTweenFrameOwner?: BrowserWindow;
  private cameraTweenGeneration = 0;
  /** The current tween's own `resolve`, so cancellation (a superseding tween, or a real user
   *  pan/zoom gesture) settles it with `false` instead of leaving the caller's `Promise` hanging
   *  forever -- `cancelAnimationFrame()` alone stops the rAF loop but never touches the Promise. */
  private cameraTweenResolve?: (arrived: boolean) => void;
  /** True for a camera tween's whole duration (set before its first frame, cleared on
   *  resolution) -- `isPanning` alone doesn't cover this: `applyZoomTransform()`'s per-frame
   *  `zoomBehavior.transform()` call on a non-transition selection fires d3-zoom's
   *  start/zoom/end synchronously within that single call, so `isPanning` flips true-then-false
   *  within one frame rather than staying true for the tween's real duration the way an actual
   *  user gesture does. */
  private isCameraTweening = false;
  /** Pending frame for the coalesced `lr-viewport-change` emission — see
   *  `scheduleViewportChange()`. Only one is ever outstanding at a time regardless of how many
   *  zoom/tick callbacks request one within the same frame. */
  private readonly viewportChangeFrame = new OwnedFrame(this);
  private linkEls: SVGLineElement[] = [];
  private linkHitEls: SVGLineElement[] = [];
  private linkLabelEls: (SVGTextElement | null)[] = [];
  /** Per-simLink-index flip cache for the length declutter gate -- `onTick()` only writes
   *  `visibility` when the boolean actually changes, not every tick. */
  private linkLabelHiddenByLength: boolean[] = [];
  private edgeLabelWidthCache = new Map<string, number>();
  /** Dangling-stub `<line>`s, index-aligned with `danglingLinks` -- cached separately from
   *  `linkEls` (real, simulated links only) so onTick() can write their positions too; see
   *  onTick()'s own comment for why a stub needs this at all. */
  private danglingLinkEls: SVGLineElement[] = [];
  private edgeLabelMeasureCanvas?: HTMLCanvasElement;
  private edgeLabelMeasureCtx?: CanvasRenderingContext2D | null;
  private readonly linkPaintVisibilityCache = new Map<string, boolean>();
  private readonly resolvedCssColorCache = new Map<string, string>();
  private reducedMotion = false;

  // @renderController GraphSpatialController
  private spatial?: GraphSpatialController;
  private spatialLoad?: Promise<void>;
  private spatialGeneration = 0;
  private layeredEngine?: typeof layeredLayout;
  private layeredLoad?: Promise<void>;
  private layeredGeneration = 0;
  private optionalLoadFailure?: 'spatial' | 'layered';
  private d3LoadFailed = false;

  private loadSpatialController() { return import('./graph-spatial-controller.js'); }
  private loadLayeredLayout() { return import('../../../internal/layered-layout.js'); }

  private ensureSpatial(): Promise<void> {
    if (this.spatial || !this.isConnected || this.view === '2d' || this.sourceList) return Promise.resolve();
    if (this.spatialLoad) return this.spatialLoad;
    const generation = ++this.spatialGeneration;
    const pending = this.loadSpatialController().then(({ GraphSpatialController }) => {
      if (generation !== this.spatialGeneration || !this.isConnected || this.view === '2d' || this.sourceList) return;
      this.spatial = this.createSpatial(GraphSpatialController);
      this.optionalLoadFailure = undefined;
      this.loadFailed = false;
      this.paintGraph();
    }, () => {
      if (generation === this.spatialGeneration && this.isConnected && this.view !== '2d') {
        this.optionalLoadFailure = 'spatial';
        this.loadFailed = true;
        this.announcements.announceAssertive(this.localize('graphSpatialUnavailable'));
        this.paintGraph();
      }
    }).finally(() => { if (this.spatialLoad === pending) this.spatialLoad = undefined; });
    this.spatialLoad = pending;
    return pending;
  }

  private ensureLayered(): Promise<void> {
    if (this.layeredEngine || !this.isConnected || this.view !== '2d' || this.layout !== 'layered') return Promise.resolve();
    if (this.layeredLoad) return this.layeredLoad;
    const generation = ++this.layeredGeneration;
    this.loading = true;
    const pending = this.loadLayeredLayout().then(({ layeredLayout }) => {
      if (generation !== this.layeredGeneration || !this.isConnected || this.view !== '2d' || this.layout !== 'layered') return;
      this.layeredEngine = layeredLayout;
      this.optionalLoadFailure = undefined;
      this.loading = !this.d3;
      this.loadFailed = false;
      if (this.d3) this.rebuildSimulation();
      this.paintGraph();
    }, () => {
      if (generation === this.layeredGeneration && this.isConnected && this.layout === 'layered') {
        this.optionalLoadFailure = 'layered';
        this.loading = false;
        this.loadFailed = true;
      }
    }).finally(() => { if (this.layeredLoad === pending) this.layeredLoad = undefined; });
    this.layeredLoad = pending;
    return pending;
  }

  /** Also settles the source pager's lazy registration and first render. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await awaitLazyChildren(this, super.getUpdateComplete());
    const pending = this.view !== '2d' ? this.spatialLoad : this.layout === 'layered' ? this.layeredLoad : undefined;
    if (pending) {
      await pending;
      if (this.isUpdatePending) return super.getUpdateComplete();
    }
    return complete;
  }

  private createSpatial(Controller: typeof GraphSpatialController): GraphSpatialController {
    return new Controller(this, {
    repaint: () => this.paintGraph(),
    model: () => this.graphModel,
    columns: () => this.sourceMode ? undefined : this.engineColumns,
    sourceMode: () => this.sourceMode,
    engineFallback: (detail) => {
      this.emit('lr-engine-fallback', detail);
      this.announcements.announceAssertive(this.localize('sentencePair', undefined, {
        first: this.localize(ENGINE_3D_REASON_MESSAGE[detail.reason]), second: this.localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]),
      }));
    },
    // Annotated so the default-string slice resolves the closed key set this lazily loaded
    // controller can request, rather than every literal in the graph.
    engineMessage: (key: Engine3dMessageKey) => this.localize(key),
    nodeRenderError: (detail) => { this.emit('lr-node-render-error', detail); this.announcements.announceAssertive(this.localize('graphCustomNodesError')); },
    effectNotice: (key) => this.announcements.announceAssertive(this.localize(key === 'graphGlowUnavailable' ? 'graphGlowUnavailable' : 'graphCustomNodesUnavailable')),
    categoryColors: () => this.withCanvasColorResolver((resolve) => Array.from({ length: 8 }, (_, index) => resolve(categoricalPaletteColor(index)))),
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    pageText: (values) => this.localize('graphSpatialPage', undefined, values),
    viewport: () => ({ width: this.safeWidth, height: this.safeHeight }),
    messages: () => this.spatialMessages(),
    communityText: (values) => this.localize('graphCommunity', undefined, values),
    nodeText: (node) => this.nodeAccessibleText(node),
    edgeText: (edge) => this.linkAccessibleText(edge),
    nodeTooltip: (node) => this.nodeTooltipText(node),
    edgeTooltip: (edge) => this.linkTooltipText(edge),
    nodeShape: (node) => this.nodeShape(node),
    paint: (nodes, edges) => this.withCanvasColorResolver((resolve) => {
      const css = this.computedStyle();
      const nodeDefault = css.getPropertyValue('--lr-graph-node-fill').trim() || css.getPropertyValue('--lr-color-brand').trim();
      const edgeDefault = css.getPropertyValue('--lr-graph-edge-color').trim() || css.getPropertyValue('--lr-color-border').trim();
      return {
        nodes: new Map(nodes.map(({ node }) => [node.id, resolve(this.nodeFill(node) ?? nodeDefault)])),
        edges: new Map(edges.map((edge) => [graphLinkIdentity(edge), resolve(sanitizeNodeColor(edge.color) ?? edgeDefault)])),
        visibleEdges: new Set(edges.filter((edge) => this.isInteractiveLink(edge, resolve, edgeDefault)).map(graphLinkIdentity)),
        text: resolve(css.getPropertyValue('--lr-color-text').trim()),
        labelHalo: resolve(css.getPropertyValue('--lr-color-surface').trim()),
        selected: resolve(css.getPropertyValue('--lr-graph-selected-color').trim() || css.getPropertyValue('--lr-color-success').trim()),
        font: css.getPropertyValue('--lr-font').trim() || css.fontFamily,
        fontSize: this.edgeLabelFontPx(),
        dimmedOpacity: finiteRange(Number(css.getPropertyValue('--lr-graph-dimmed-opacity').trim() || 0.35), 0.35, 0, 1),
      };
    }),
    activate: (hit, event) => {
      if (this.sourceDiagramBlocked) return;
      if (hit.kind === 'node') {
        const position = this.spatial?.position(hit.id);
        if (!position) return;
        const current = this.selectionActionAuthority();
        this.emit('lr-node-activate', { nodeId: hit.id, ...position });
        if (current()) this.emitSelectionIntent('node', hit.id, event.ctrlKey || event.metaKey);
      } else this.onLinkClick(hit.edge, event);
    },
    expand: (nodeId) => this.emit('lr-node-expand', { nodeId }),
    hover: (phase, hit) => {
      if (hit.kind === 'node') this.emit(phase === 'enter' ? 'lr-node-enter' : 'lr-node-leave', { nodeId: hit.id });
      else this.emitEdgeHover(phase, this.linkHoverDetail(hit.edge));
    },
    community: (community) => this.onCommunityClick(community),
    cameraChanged: (camera) => this.emit('lr-camera-change', { camera }),
    viewChanged: () => this.emit('lr-graph-view-change', { view: this.view }),
    unavailable: () => this.announcements.announceAssertive(this.localize('graphSpatialUnavailable')),
    clearSelection: () => this.clearSelection(),
    afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
    });
  }

  private spatialMessages(): Readonly<Record<string, string>> {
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
    // Normalizing accessors keep their defaults in private fields; record the same first-update
    // changes the former plain reactive fields did, which the first-pass observer arming reads.
    for (const name of ['renderer', 'fitTo', 'selectionMode'] as const) this.requestUpdate(name, undefined);
    new ThemeWatcher(this, () => {
      const reduced = prefersReducedMotion(this);
      if (reduced !== this.reducedMotion) {
        this.reducedMotion = reduced;
        if (reduced) this.simulation?.stop();
        else if (this.visible && this.view === '2d' && this.safeSeed == null) this.simulation?.restart();
      }
      this.invalidateStyleCaches();
      this.refreshRelativeSize();
      if (this.view !== '2d') this.spatial?.invalidate();
      else if (this.renderer === 'canvas') this.markCanvasDirty();
    }, ['(prefers-reduced-motion: reduce)']);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'role' && oldValue !== value && !this.syncingGraphHostRole) {
      this.authorRole = value;
    }
  }

  private hostOwnsGraphSemantics(): boolean {
    return this.hasAttribute('aria-label');
  }

  private syncGraphHostRole(): void {
    if (this.authorRole !== null) return;
    this.syncingGraphHostRole = true;
    try {
      if (this.hostOwnsGraphSemantics()) this.setAttribute('role', 'group');
      else this.removeAttribute('role');
    } finally {
      this.syncingGraphHostRole = false;
    }
  }

  private get ownerWindow(): BrowserWindow | undefined {
    return (
      (this.ownerDocument.defaultView as BrowserWindow | null) ?? undefined
    );
  }

  private computedStyle(): CSSStyleDeclaration {
    const view = this.ownerWindow;
    return view ? view.getComputedStyle(this) : this.style;
  }

  /** Resolved colors, paint visibility and label widths all read the inherited cascade, which a
   *  reparent, adoption or theme change can replace without any property change. */
  private invalidateStyleCaches(): void {
    this.linkPaintVisibilityCache.clear();
    this.resolvedCssColorCache.clear();
    this.edgeLabelWidthCache.clear();
    this.navigableLinksCache = undefined;
    this.canvasScene = undefined;
    this.pickDirty = true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) { this.invalidateStyleCaches(); this.refreshRelativeSize(); }
    this.sourceInputs = undefined; this.syncGraphSource();
    // A detached property can round-trip to its original value while replacing its render node.
    // Even when every keyed request is a no-op, rebind d3 to the surviving renderer on reconnect.
    if (this.detachedGraphChanges.size) {
      for (const [key, previous] of this.detachedGraphChanges)
        this.requestUpdate(key as keyof this, previous as this[keyof this]);
      this.detachedGraphChanges.clear();
      this.paintGraph();
    }
    this.reducedMotion = prefersReducedMotion(this);
    // fitTo="container" measures through the host
    // resize observer in either renderer and whether or not d3 has loaded yet. A reparent both
    // drops the previous instance (disconnectedCallback) and can land the host in a
    // differently-sized container, and produces no property change for updated() to react to --
    // so re-arm and re-measure right here. A changed measurement is reactive state, so the
    // re-center/redraw still runs from updated() exactly as it does for an observer-delivered
    // resize; there is nothing extra to do here. On a FIRST mount this runs before willUpdate()
    // has written --_lr-graph-requested-height, which is why measureHostBox() writes it itself.
    if (this.fitTo === 'container') {
      this.syncHostResizeObserver();
      this.measureHostBox();
    }
    if (this.view === '2d') this.connect2d();
    else { this.loading = false; void this.ensureSpatial(); this.paintGraph(); }
  }

  private setGraphVisibility(visible: boolean): void {
    const wasVisible = this.visible;
    this.visible = visible;
    if (!visible) this.simulation?.stop();
    else if (!wasVisible) {
      if (!this.reducedMotion && this.safeSeed == null && this.view === '2d' &&
        this.simulation && this.simulation.alpha() > this.simulation.alphaMin()) this.simulation.restart();
      if (this.canvasDrawPending) { this.canvasDrawPending = false; this.scheduleCanvasDraw(); }
    }
  }

  private connect2d(): void {
    // Observe the host on entry to 2D, including reconnects, before loading d3.
    const Observer = this.ownerWindow?.IntersectionObserver;
    if (!this.intersectionObserver && Observer) {
      this.intersectionObserver = new Observer((entries) => {
        this.setGraphVisibility(entries.at(-1)?.isIntersecting ?? true);
      });
      this.intersectionObserver.observe(this);
    }
    // Disconnecting abandoned an unfinished layered load. Restart it here, not in the next update:
    // `updateComplete` read right after the reconnect can settle before that update starts.
    if (this.hasUpdated && !this.loadFailed) void this.ensureLayered();
    // A reconnect (e.g. a drag-and-drop reparent that keeps this same
    // element instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between — this.d3 is already set from
    // the initial mount, and the live simulation/DOM are still intact
    // (disconnectedCallback only stops the simulation's timer, it doesn't
    // tear anything down). Redoing the lazy-load + rebuildSimulation() here
    // would discard every already-settled node's position and restart the
    // whole ~300-tick alpha=1 settle animation for no reason — just resume
    // the existing simulation in place instead.
    if (this.d3) {
      if (this.visible && !this.reducedMotion && this.safeSeed == null) this.simulation?.restart();
      // renderer="canvas" mode's own resize/DPR watchers are torn down by disconnectedCallback()
      // below on every disconnect (including this reconnect) -- the <canvas> element itself
      // survived the reparent along with the rest of this shadow tree (canvasEl === zoomedEl still
      // holds), so re-arm them in place instead of waiting for a property-driven update that a bare
      // reparent never triggers.
      if (
        this.renderer === 'canvas' &&
        this.canvasEl &&
        this.canvasEl === this.zoomedEl
      ) {
        this.ensureCanvasOwnerRealm();
        this.syncHostResizeObserver();
        this.watchCanvasDpr();
        this.markCanvasDirty();
      }
      return;
    }
    const generation = ++this.loadGeneration;
    const pending = this.loadLibrary().then(async (mods) => {
      // Keep the server-rendered loading branch stable through Lit's first browser update. A
      // cached/fast d3 import may otherwise switch render() to SVG before declarative-shadow-DOM
      // hydration has claimed its markers, producing a mismatch and replacing the whole shadow
      // tree. The shared browser-state seam delays only the hydrating branch change; client-only
      // mounts proceed as soon as their initial update completes.
      try {
        await super.getUpdateComplete();
      } catch {
        return;
      }
      await new Promise<void>((resolve) =>
        this.updateBrowserDerivedState(resolve)
      );
      if (generation !== this.loadGeneration || !this.isConnected) return;
      this.loading = false;
      // A null module means the optional `d3` peer isn't installed — fail closed into the visible
      // error branch plus its light-DOM alert rather than leaving a blank surface. Guarded on
      // `mods` alone: a disconnect is not a load failure.
      if (!mods) {
        this.d3LoadFailed = true;
        this.loadFailed = true;
        return;
      }
      this.d3LoadFailed = false;
      this.loadFailed = false;
      // The element may have been removed from the DOM while the dynamic
      // d3 imports were in flight — don't spin up a simulation for a
      // detached instance (disconnectedCallback's cleanup already ran).
      this.d3 = mods;
      this.rebuildSimulation();
    }).finally(() => { if (this.libraryLoad === pending) this.libraryLoad = undefined; });
    this.libraryLoad = pending;
  }

  override disconnectedCallback(): void {
    this.finishDeferredCamera(false);
    this.sourceRestoreFocus = null;
    this.sourceNavigation++; this.sourceEpoch++; this.sourceInputs = undefined; this.sourcePageInputs = undefined; this.sourceFailureInputs = undefined;
    super.disconnectedCallback();
    this.spatialGeneration++;
    this.layeredGeneration++;
    this.spatialLoad = undefined;
    this.layeredLoad = undefined;
    this.spatial?.disconnect();
    this.loadGeneration += 1;
    this.simulation?.stop();
    this.finishCanvasNodeDrag(undefined, true, false);
    this.takeCanvasPointerDown();
    this.isDragging = false;
    this.isPanning = false;
    // Retiring the tween also settles pending focusNode() and fit() calls.
    this.cancelCameraTween();
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = undefined;
    this.hostResizeObserver?.disconnect();
    this.hostResizeObserver = undefined;
    this.hostResizeObserverDocument = undefined;
    this.stopCanvasDpr?.();
    this.stopCanvasDpr = undefined;
    this.canvasDrawFrame.cancel();
    this.hoverFrame.cancel();
    this.pendingHover = undefined;
    this.canvasHover = undefined;
    this.retireSvgHover();
    this.canvasTooltipEl?.setAttribute('hidden', '');
    this.pendingGraphItemFocus = undefined;
    this.viewportChangeFrame.cancel();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelCameraTween();
    this.sourceRestoreFocus = null;
    this.announcements.adopted();
    this.sourceEpoch++; this.sourceNavigation++; this.sourceInputs = undefined; this.sourceFailureInputs = undefined;
    this.sourceScene.adopted(); this.sourcePages.adopted(); this.requestUpdate('sourceState', null);
    this.invalidateStyleCaches();
    this.ensureCanvasOwnerRealm();
  }

  /** Coalesces every pan/zoom/tick-driven `lr-viewport-change` emission into at most one per
   *  animation frame -- called from both the svg/canvas zoom handlers and `onTick()`, all of which
   *  can fire far more often than once per frame (a wheel-zoom gesture, a settling simulation). */
  private scheduleViewportChange(): void {
    if (this.view !== '2d') return;
    if (this.viewportChangeFrame.pending) return;
    this.viewportChangeFrame.schedule(() => {
      const transform =
        this.renderer === 'canvas' || !this.d3 || !this.zoomedEl
          ? this.canvasCamera
          : this.d3.zoomTransform(this.zoomedEl);
      this.emit('lr-viewport-change', {
        zoom: transform.k,
        x: transform.x,
        y: transform.y,
      });
    });
  }

  /**
   * A caller-supplied `radius` is clamped to [MIN_RADIUS, MAX_RADIUS] (and a
   * non-finite/NaN value falls back to the same default average as an unset
   * one) — an unclamped 0/negative radius would render an invisibly small
   * `<circle>` that's still `role="button" tabindex="0"`, an invisible,
   * focusable/clickable control with no visible focus indicator.
   */
  private nodeRadius(n: LyraGraphNode): number {
    const r = n.radius ?? (MIN_RADIUS + MAX_RADIUS) / 2;
    return Number.isFinite(r)
      ? Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, r))
      : (MIN_RADIUS + MAX_RADIUS) / 2;
  }

  /** Link stroke width reaches SVG paint, canvas stroke/arrowhead math, and the picking surface.
   *  Keep those three representations synchronized on one finite, non-negative value. */
  private safeLinkWidth(link: Pick<LyraGraphEdge, 'width'>): number {
    return finiteRange(link.width ?? 1.5, 1.5, 0);
  }

  /** Invisible edge paint never creates a pointer/keyboard control. The edge remains in
   * `simLinks` and the offscreen topology summary, but is excluded from navigation and picking. */
  private isInteractiveLink(
    link: SimLink,
    resolveColor: (value: string) => string,
    defaultPaint: string
  ): boolean {
    if (this.safeLinkWidth(link) <= 0) return false;
    const effectivePaint = sanitizeNodeColor(link.color) ?? defaultPaint;
    const color = effectivePaint
      ? resolveColor(effectivePaint).trim().toLowerCase()
      : undefined;
    if (!color) return true;
    if (
      color === 'transparent' ||
      (/^#[\da-f]{4}$/.test(color) && color.endsWith('0'))
    )
      return false;
    if (/^#[\da-f]{8}$/.test(color) && color.endsWith('00')) return false;
    if (/\/\s*0(?:\.0+)?%?\s*\)$/.test(color)) return false;
    if (/^(?:rgba|hsla)\(/.test(color) && /,\s*0(?:\.0+)?\s*\)$/.test(color))
      return false;
    const cached = this.linkPaintVisibilityCache.get(color);
    if (cached !== undefined) return cached;
    // Canvas parsing supplies the effective alpha for modern CSS colors such as color(),
    // color-mix(), lab()/oklab() and translucent system colors without duplicating their grammar.
    // A parser/readback failure stays operable, avoiding a false claim that an unfamiliar but
    // visible color is transparent.
    const visible = readCanvasRgba(this.ownerDocument, color)?.[3] !== 0;
    this.linkPaintVisibilityCache.set(color, visible);
    return visible;
  }

  /** Invalidate for paint changes and rebuilt links. Cursor repair can read the cache before a rebuild. */
  private navigableLinksCache?: SimLink[];

  private navigableLinks(): SimLink[] {
    if (!this.navigableLinksCache) {
      this.navigableLinksCache = this.simLinks.length
        ? this.withCanvasColorResolver((resolveColor) => {
            const computed = this.computedStyle();
            const defaultPaint =
              computed.getPropertyValue('--lr-graph-edge-color').trim() ||
              computed.getPropertyValue('--lr-color-border').trim();
            return this.simLinks.filter((link) =>
              this.isInteractiveLink(link, resolveColor, defaultPaint)
            );
          })
        : [];
    }
    return this.navigableLinksCache;
  }

  /** A `width`/`height` input in pixels: a number as given, a CSS length resolved against this
   *  element, `NaN` (the caller's fallback) for anything unresolvable. */
  private lengthInPixels(value: number | string): number {
    return typeof value === 'string'
      ? (resolveCssTokenLength(value, { host: this }) ?? Number.NaN)
      : value;
  }
  private get requestedWidth(): number {
    return finiteRange(this.lengthInPixels(this.width), 800, 1);
  }
  private get requestedHeight(): number {
    return finiteRange(this.lengthInPixels(this.height), 600, 1);
  }

  /** `width`/`height` normalized to a finite, positive viewport size — an invalid attribute value
   *  would otherwise flow straight into `forceCenter`, the SVG `viewBox`, and the canvas backing
   *  store's `width`/`height`, producing `NaN` geometry/transforms that silently render nothing
   *  instead of erroring. Under `fitTo === 'container'` the measured host content box replaces
   *  them, with the normalized numeric value still the fallback for every frame before a usable
   *  measurement exists (see `measureHostBox()`). */
  private get safeWidth(): number {
    const requested = this.requestedWidth;
    const measured = this.fitTo === 'container' && this.containerSize;
    return measured ? finiteRange(measured.width, requested, 1) : requested;
  }
  private get safeHeight(): number {
    const requested = this.requestedHeight;
    const measured = this.fitTo === 'container' && this.containerSize;
    return measured ? finiteRange(measured.height, requested, 1) : requested;
  }

  /** Records a freshly measured host content box, returning whether it actually changed.
   *
   *  Rounding to whole CSS pixels is the jitter damper: a fractional layout, a browser zoom level
   *  or a scrollbar appearing for one frame otherwise re-renders every node and re-centers the
   *  layout for a difference nobody can see. No extra `requestAnimationFrame` coalescing is
   *  layered on top -- `ResizeObserver` already delivers at most once per frame, so a second
   *  frame of delay would only add latency plus another cancellation path to leak. A zero or
   *  negative box (detached, `display: none`) is rejected rather than collapsing the drawing space
   *  to nothing; `safeWidth`/`safeHeight`'s numeric fallback keeps applying. */
  private recordContainerSize(width: number, height: number): boolean {
    const w = Math.round(finiteRange(width, 0, 0));
    const h = Math.round(finiteRange(height, 0, 0));
    if (w <= 0 || h <= 0) return false;
    if (this.containerSize?.width === w && this.containerSize?.height === h)
      return false;
    this.containerSize = { width: w, height: h };
    return true;
  }

  /** Measures the host synchronously, so the very first painted frame already uses the real box
   *  instead of the 800x600 numeric fallback -- waiting for the observer's first callback is
   *  exactly the "hard-coded fallback size for the frames before the first measurement" a consumer
   *  otherwise hand-rolls. `clientWidth`/`clientHeight` are the content box (already integral, and
   *  scrollbars excluded), matching what `ResizeObserver`'s `contentRect` reports afterwards for
   *  this component's own unpadded, unbordered host; a consumer who adds padding to the host gets
   *  that first frame padding-inclusive and the observer's own content-box reading from then on. */
  private measureHostBox(): boolean {
    // A detached host has no box to read, and `clientWidth` on one is a layout flush that can only
    // ever return 0 -- skip it rather than paying for the same rejected measurement every update.
    if (!this.isConnected) return false;
    // Size the host before reading it: `:host`'s block-size resolves through
    // --_lr-graph-requested-height, and until that property is written the cascade falls through to
    // its --lr-size-24rem last resort. Measuring there records 384px and then suppresses every
    // later synchronous measurement (they only run while no box is on record), so the first painted
    // frame draws a 384-tall drawing space inside a host that is `height` tall -- the exact
    // letterbox this mode removes. The write is idempotent and derives only from the numeric
    // `height`, so it can never feed a measurement back into the box it measures.
    this.syncRequestedHeightVar();
    return this.recordContainerSize(this.clientWidth, this.clientHeight);
  }

  /** Writes the private `--_lr-graph-requested-height` fallback that `:host`'s block-size resolves
   *  through (see graph.styles.ts), from `height` normalized to pixels. Kept private and beneath
   *  the author-facing `--lr-canvas-reserved-height` so an ancestor's reservation always still
   *  wins. Always finite (the fallback is 600), so there is no unset branch to handle.
   *  Deliberately normalizes `height` directly rather than reading `safeHeight`: under
   *  `fitTo === 'container'` safeHeight IS the measured box, and writing that back into the
   *  property that sizes the host would close a measure -> resize -> measure loop. */
  private syncRequestedHeightVar(): void {
    this.resolvedSize = this.relativeSizeKey();
    this.style.setProperty(
      '--_lr-graph-requested-height',
      `${this.requestedHeight}px`
    );
  }

  /** The pixel size a string `width`/`height` last resolved to; empty while both are numbers. */
  private resolvedSize = '';
  private relativeSizeKey(): string {
    return typeof this.width === 'string' || typeof this.height === 'string'
      ? `${this.requestedWidth}|${this.requestedHeight}` : '';
  }

  /** `em`, `rem`, viewport and `var()` sizes resolve against the cascade, which a reparent, an
   *  adoption or a theme change replaces without a property change. Re-enters the ordinary
   *  `height` update only when the pixel size really moved. */
  private refreshRelativeSize(): void {
    if (this.isConnected && this.relativeSizeKey() !== this.resolvedSize) this.requestUpdate('height', undefined);
  }

  /** `minZoom`/`maxZoom` normalized to finite, positive scale bounds before ever reaching
   *  d3-zoom's `scaleExtent()` or a camera-clamp `Math.min`/`Math.max` — a non-finite bound would
   *  otherwise poison every subsequent zoom/pan computation with `NaN`. */
  private get safeMinZoom(): number {
    return finiteRange(this.minZoom, 0.1, 0.001, 1000);
  }
  private get safeMaxZoom(): number {
    return finiteRange(this.maxZoom, 8, 0.001, 1000);
  }

  /** Stable ascending zoom domain used by d3 and every imperative camera clamp. */
  private get effectiveZoomBounds(): Readonly<{ min: number; max: number }> {
    const min = this.safeMinZoom;
    const max = this.safeMaxZoom;
    return Object.freeze({ min: Math.min(min, max), max: Math.max(min, max) });
  }

  /** `edgeLabelMinZoom` is compared directly against the live camera scale (same domain as
   *  `minZoom`/`maxZoom`), so it's normalized with the same bounds -- a non-finite value would
   *  otherwise make every `>=`/`<` comparison against it silently `false`/`true` forever. */
  private get safeEdgeLabelMinZoom(): number {
    return finiteRange(this.edgeLabelMinZoom, 0.6, 0.001, 1000);
  }

  /** An explicit `nodeLabels` always wins; unset preserves each renderer's own pre-existing
   *  default instead of picking a single shared literal default that would change one of them --
   *  see `nodeLabels`'s own doc. */
  private get resolvedNodeLabelsMode(): LyraGraphNodeLabelsMode {
    return this.nodeLabels ?? (this.renderer === 'canvas' ? 'zoom' : 'always');
  }

  /** `renderer="canvas"`'s own node-label visibility, folding `resolvedNodeLabelsMode` in with the
   *  live camera scale -- `'zoom'`'s threshold check only applies at this one call site, so it's
   *  centralized here rather than repeated at both `buildCanvasScene()`'s and `drawCanvas()`'s own
   *  call sites. */
  private canvasNodeLabelsVisible(): boolean {
    const mode = this.resolvedNodeLabelsMode;
    if (mode === 'none') return false;
    if (mode === 'zoom') return this.canvasCamera.k >= NODE_LABEL_MIN_ZOOM;
    return true; // 'always' -- an unrecognized attribute value also fails open to visible.
  }

  /** `seed`, normalized to a finite integer when set -- `undefined` (unseeded/random) is left
   *  untouched, since it's a meaningful third state, not a missing number. Without this,
   *  `hashNodeSeed`/`mulberry32`'s `>>> 0` coercion would silently fold `NaN`/`Infinity` to `0`
   *  instead of normalizing an out-of-range attribute value the way every other numeric prop here
   *  does. */
  private get safeSeed(): number | undefined {
    return this.seed == null ? undefined : finiteInteger(this.seed, 0);
  }

  /** `chargeStrength` is a signed d3-force strength (negative = repulsion, positive = attraction)
   *  — only guarded for finiteness, not clamped to a range, since either sign is a legitimate
   *  value. */
  private get safeChargeStrength(): number {
    return finiteNumber(this.chargeStrength, -300);
  }

  /** `edgeDistance` normalized to a finite, non-negative pixel distance — feeds `forceLink()`'s
   *  `distance()`, the layered layout's `gapY`, and the neighbor-jitter spawn radius, none of
   *  which have a sane meaning for a negative/non-finite value. */
  private get safeLinkDistance(): number {
    return finiteRange(this.edgeDistance, 100, 0);
  }

  private nodeTypeIndex?: [
    readonly LyraNodeTypeStyle[],
    Map<string, [LyraNodeTypeStyle, number]>,
  ];

  /** A node's type and palette slot, indexed once per `nodeTypes` model. */
  private nodeTypeEntry(
    node: LyraGraphNode
  ): [LyraNodeTypeStyle, number] | undefined {
    const types = this.graphModel.nodeTypes;
    if (this.nodeTypeIndex?.[0] !== types) {
      const labeled = this.labeledNodeTypes();
      this.nodeTypeIndex = [
        types,
        new Map(
          types.map((type, index): [string, [LyraNodeTypeStyle, number]] => {
            const slot = labeled.indexOf(type);
            return [type.id, [type, slot < 0 ? index : slot]];
          })
        ),
      ];
    }
    return node.type == null ? undefined : this.nodeTypeIndex[1].get(node.type);
  }

  private resolveNodeType(node: LyraGraphNode): LyraNodeTypeStyle | undefined {
    return this.nodeTypeEntry(node)?.[0];
  }

  private nodeShape(node: LyraGraphNode): 'circle' | 'square' | 'diamond' {
    return this.resolveNodeType(node)?.shape ?? 'circle';
  }

  /** `nodeTypes` filtered to a non-blank `label`, in the same order `lr-graph-legend` renders its
   *  rows in (its `render()` applies an identical filter before assigning a row its palette
   *  index). Keeping this filter in sync here is what keeps a node's categorical fallback color
   *  matching the swatch color a paired legend shows for the same type. */
  private labeledNodeTypes(): readonly LyraNodeTypeStyle[] {
    return this.graphModel.nodeTypes.filter(
      (candidate) =>
        typeof candidate?.label === 'string' && candidate.label.trim().length > 0
    );
  }

  /** Resolution precedence: `node.color` (existing, most specific) > matched `LyraNodeTypeStyle.color`
   *  > the ordered categorical fallback palette by the type's index among label-bearing `nodeTypes`
   *  entries, matching `lr-graph-legend`'s own row order > (returns `undefined`, letting the
   *  untyped `--lr-graph-node-fill` token default apply). Both data-driven color sources pass the
   *  existing `sanitizeNodeColor()`. A blank-label type itself (never shown as its own legend row)
   *  falls back to its raw `nodeTypes` position, since there is no legend row to stay in sync with. */
  private nodeFill(node: LyraGraphNode): string | undefined {
    const ownColor = sanitizeNodeColor(node.color);
    if (ownColor) return ownColor;
    const entry = this.nodeTypeEntry(node);
    if (!entry) return undefined;
    return sanitizeNodeColor(entry[0].color) || categoricalPaletteColor(entry[1]);
  }

  /** `this.nodes` filtered down to the ids `hiddenTypes` doesn't hide -- an untyped node (`type ==
   *  null`) is never hidden, regardless of `hiddenTypes`' contents. */
  private visibleNodes(): readonly LyraGraphNode[] {
    const hiddenTypes = canonicalIdentityList(this.hiddenTypes);
    if (!hiddenTypes.length) return this.graphModel.nodes;
    const hidden = new Set(hiddenTypes);
    return this.graphModel.nodes.filter(
      (n) => n.type == null || !hidden.has(n.type)
    );
  }

  /** Resolves `this.edges` against an already-built `byId` node map: a link whose source isn't in
   *  `byId` is dropped (hidden source, or a genuinely missing one); a link whose target isn't in
   *  `byId` either stubs as a dangling link (target id doesn't exist in `this.nodes` at all) or is
   *  dropped (target exists but is hidden by `hiddenTypes`). Shared by both the force and layered
   *  layout paths in `rebuildSimulation()`. */
  private resolveLinksAgainst(byId: Map<string, SimNode>): {
    resolved: SimLink[];
    dangling: SimLink[];
  } {
    const nodeExists = new Set(this.graphModel.nodes.map((n) => n.id));
    const resolved: SimLink[] = [];
    const dangling: SimLink[] = [];
    for (const l of this.graphModel.links) {
      const source = byId.get(l.source);
      if (!source) continue;
      const target = byId.get(l.target);
      if (target) {
        resolved.push(copyGraphLinkIdentity(l, { ...l, source, target }));
      } else if (!nodeExists.has(l.target)) {
        dangling.push(
          copyGraphLinkIdentity(l, {
            ...l,
            source,
            target: { id: l.target, x: source.x, y: source.y } as SimNode,
            dangling: true,
          })
        );
      }
    }
    return { resolved, dangling };
  }

  /** Memoized `visibleCommunities()` result -- `undefined` means "stale, recompute on next call".
   *  Cleared from `willUpdate()` whenever `simNodes`/`communities` actually change, the same
   *  structural-change gate `applyInteractions()` re-caches its own DOM lookups on, so every other
   *  call site (roving-ring math, `render()`'s template, keyboard navigation) shares one
   *  indexed membership join per structural update, with member ordering performed once. */
  private visibleCommunitiesCache?: {
    community: LyraGraphCommunity;
    members: SimNode[];
  }[];

  /** `communities` narrowed to entries with at least one currently-visible member -- a community
   *  whose members are all hidden by `hiddenTypes` (or that starts out empty) draws no hull and
   *  doesn't occupy a roving-ring slot. */
  private visibleCommunities(): {
    community: LyraGraphCommunity;
    members: SimNode[];
  }[] {
    if (!this.visibleCommunitiesCache) {
      const byCommunity = new Map<string, SimNode[]>();
      const positions = new Map<string, number>();
      this.simNodes.forEach((node, index) => {
        positions.set(node.id, index);
        if (node.communityId != null) {
          const members = byCommunity.get(node.communityId);
          if (members) members.push(node); else byCommunity.set(node.communityId, [node]);
        }
      });
      this.visibleCommunitiesCache = this.graphModel.communities.flatMap(community => {
        const members = new Map<string, SimNode>();
        for (const node of byCommunity.get(community.id) ?? []) members.set(node.id, node);
        for (const id of community.memberIds ?? []) {
          const node = this.simNodeById.get(id);
          if (node) members.set(id, node);
        }
        const ordered = [...members.values()].sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
        return ordered.length ? [{ community, members: ordered }] : [];
      });
    }
    return this.visibleCommunitiesCache;
  }

  private communityHull(members: SimNode[]): HullPoint[] {
    return convexHull(members.map((n) => ({ x: n.x ?? 0, y: n.y ?? 0 })));
  }

  private onCommunityClick(community: LyraGraphCommunity): void {
    this.emit('lr-community-activate', { communityId: community.id });
  }

  /** The leading `<time>` of the motion token, in either CSS unit (`180ms ease-out`, `0.3s`). */
  private cameraTransitionMs(): number {
    const parsed = parseCssTimeToken(
      this.computedStyle().getPropertyValue('--lr-transition-base')
    )?.ms;
    return parsed !== undefined && parsed >= 0 ? parsed : 180;
  }

  private cancelCameraTween(): void {
    this.cameraTweenGeneration += 1;
    if (this.cameraTweenId != null) {
      try {
        this.cameraTweenFrameOwner?.cancelAnimationFrame(this.cameraTweenId);
      } catch {
        // Ignore cancellation errors if the previous window was torn down.
      }
      this.cameraTweenId = undefined;
      this.cameraTweenFrameOwner = undefined;
    }
    this.isCameraTweening = false;
    const resolve = this.cameraTweenResolve;
    if (resolve) {
      this.cameraTweenResolve = undefined;
      resolve(false);
    }
  }

  /** Writing a transform on a plain (non-transition) selection makes d3-zoom fire its own
   *  start/zoom/end sequence synchronously, in this same call -- `isApplyingZoomTransform` lets
   *  the zoom `'start'` handler tell that self-triggered echo apart from a genuine external
   *  gesture, so a camera tween's own per-frame write doesn't cancel itself. */
  private isApplyingZoomTransform = false;

  private applyZoomTransform(transform: D3ZoomTransform): void {
    if (!this.d3 || !this.zoomedEl || !this.zoomBehavior) return;
    this.isApplyingZoomTransform = true;
    try {
      this.zoomBehavior.transform(this.d3.select(this.zoomedEl), transform);
    } finally {
      this.isApplyingZoomTransform = false;
    }
  }

  /** Animates from the zoom behavior's current transform toward `computeTarget()`'s result via a
   *  rAF tween that calls `zoomBehavior.transform()` every frame -- keeps d3-zoom's own internal
   *  state consistent (so the next user pan doesn't jump), unlike writing the `<g>` transform
   *  attribute directly. `computeTarget` is re-invoked on every single frame (not read once
   *  up-front) so the tween keeps tracking a still-settling force simulation's live node positions
   *  instead of tweening toward a stale snapshot from the moment the call was made --
   *  `focusNode()`/`fit()` are just as likely to run while the graph is still animating its initial
   *  layout as after it's settled. `prefers-reduced-motion` jumps straight to one write of the
   *  then-current target. A concurrent call cancels the previous tween -- resolves `true` on
   *  genuine arrival, `false` if superseded or interrupted by a user gesture before completing. */
  private tweenCamera(computeTarget: () => D3ZoomTransform | null): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.d3 || !this.zoomedEl || !this.zoomBehavior) {
        resolve(false);
        return;
      }
      this.cancelCameraTween();
      const generation = ++this.cameraTweenGeneration;
      this.cameraTweenResolve = resolve;
      this.isCameraTweening = true;
      const ownerDoc = this.ownerDocument;
      const frameOwner = ownerDoc.defaultView as BrowserWindow | null;
      if (!frameOwner || !this.isConnected) {
        this.isCameraTweening = false;
        this.cameraTweenResolve = undefined;
        resolve(false);
        return;
      }
      if (prefersReducedMotion(this)) {
        const target = computeTarget();
        this.isCameraTweening = false;
        this.cameraTweenResolve = undefined;
        if (target) this.applyZoomTransform(target);
        resolve(target !== null);
        return;
      }
      const current = this.d3.zoomTransform(this.zoomedEl);
      const duration = this.cameraTransitionMs();
      const start = frameOwner.performance.now();
      const startK = current.k as number;
      const startX = current.x as number;
      const startY = current.y as number;
      const scheduleStep = (): void => {
        try {
          this.cameraTweenFrameOwner = frameOwner;
          this.cameraTweenId = frameOwner.requestAnimationFrame(step);
        } catch {
          this.cancelCameraTween();
        }
      };
      const step = (now: number): void => {
        if (generation !== this.cameraTweenGeneration || this.cameraTweenResolve !== resolve) return;
        if (!this.isConnected || this.ownerDocument !== ownerDoc || this.ownerWindow !== frameOwner) {
          this.cancelCameraTween();
          return;
        }
        // A frame timestamp is the frame's start, which can precede the moment the tween began.
        const t = !prefersReducedMotion(this) && duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
        const target = this.zoomedEl?.isConnected ? computeTarget() : null;
        // The framed content can disappear mid-tween (every node removed): settle, don't throw.
        if (!target) { this.cancelCameraTween(); return; }
        const targetK = target.k as number;
        const targetX = target.x as number;
        const targetY = target.y as number;
        this.applyZoomTransform(
          this.d3!.zoomIdentity.translate(
            startX + (targetX - startX) * t,
            startY + (targetY - startY) * t
          ).scale(startK + (targetK - startK) * t)
        );
        if (t < 1) {
          scheduleStep();
        } else {
          this.cameraTweenId = undefined;
          this.cameraTweenFrameOwner = undefined;
          this.isCameraTweening = false;
          this.cameraTweenResolve = undefined;
          resolve(true);
        }
      };
      // Keep the frame owner paired with generation and document checks so disconnect, adoption,
      // or a detached realm always settles the caller's promise cleanly instead of hanging.
      scheduleStep();
    });
  }

  /** Animates the camera so `id` centers in the viewport (the `width` x `height` viewBox), at
   *  `options.zoom` (clamped to `[minZoom, maxZoom]`) or the current scale when omitted. Resolves
   *  `true` on arrival; `false` for an id with no matching entry in `simNodes` -- there's nothing
   *  to center on. Announces `graphNodeFocused` through the shared light-DOM sink. Does not move DOM
   *  focus -- this is a camera operation, not a roving-focus one. */
  async focusNode(id: string, options?: { zoom?: number | undefined }): Promise<boolean> {
    if (this.sourceMode) {
      if (typeof id !== 'string' || !id.length || id.length + 5 > 65_536) return false;
      if (this.sourceList) return this.revealSourceRecord(`node:${id}`, false);
      this.sourceNavigation++; const current = this.sourceAuthority();
      if (!await this.ensureSourceScene(`node:${id}`, current) || !current()) return false;
      return this.focusSceneNode(id, options, current);
    }
    if (this.graphColumnsBlocked) return false;
    return this.focusSceneNode(id, options);
  }

  private async focusSceneNode(id: string, options?: { zoom?: number }, currentSource: () => boolean = () => true): Promise<boolean> {
    if (this.sourceMode && this.view === '2d' && this.libraryLoad) {
      await this.libraryLoad;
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
        const columnRow = !this.sourceMode ? this.engineColumns?.row(id) : undefined;
        const node = columnRow === undefined ? this.graphModel.nodes.find((candidate) => candidate.id === id) : { id, label: this.engineColumns?.columns.labels?.[columnRow] };
        if (node) this.announcements.announcePolite(this.localize('graphNodeFocused', undefined, { label: this.nodeAccessibleText(node) }));
      }
      return focused ?? false;
    }
    this.finishDeferredCamera(false);
    if (!this.loadFailed && (!this.hasUpdated || this.isConnected) && this.cameraNeedsLayout()) {
      const ready = await new Promise<boolean>(resolve => {
        this.deferredCamera = resolve;
        if (this.isConnected) this.syncHostResizeObserver();
      });
      if (!ready || !currentSource() || this.view !== '2d' || !this.isConnected) return false;
    }
    const node = this.simNodes.find((n) => n.id === id);
    if (!node || !this.d3 || !this.zoomedEl || !this.zoomBehavior) return false;
    const current = this.d3.zoomTransform(this.zoomedEl);
    const bounds = this.effectiveZoomBounds;
    const k = finiteRange(
      options?.zoom ?? (current.k as number),
      current.k as number,
      bounds.min,
      bounds.max
    );
    // A node removed mid-tween ends the move (resolving false) instead of flying to a stale point.
    const arrived = await this.tweenCamera(() =>
      this.simNodeById.get(node.id) !== node ? null : this.d3!.zoomIdentity.translate(
        this.safeWidth / 2 - k * (node.x ?? 0),
        this.safeHeight / 2 - k * (node.y ?? 0)
      ).scale(k)
    );
    if (arrived && currentSource()) {
      this.graphLiveText = this.localize('graphNodeFocused', undefined, {
        label: this.nodeAccessibleText(node),
      });
    }
    return arrived && currentSource();
  }

  /** Animates the camera to frame the bounding box of every currently visible node position (plus
   *  each node's own radius) at the largest scale that fits within `width` x `height` minus
   *  `padding` viewport-px on each side (clamped to `[minZoom, maxZoom]`). Silent -- no data
   *  changed, so no announcement. A no-op with no visible nodes. */
  fit(options?: { padding?: number | undefined }): void {
    if (this.graphColumnsBlocked) return;
    if (this.view !== '2d') {
      if (this.spatial) this.spatial.fit(options?.padding);
      // The renderer's canvas is only measurable after the update that paints it.
      else if (this.isConnected) void this.ensureSpatial().then(() => this.updateComplete).then(() => { if (this.isConnected && this.view !== '2d') this.spatial?.fit(options?.padding); });
      return;
    }
    this.finishDeferredCamera(false);
    if (!this.loadFailed && (!this.hasUpdated || this.isConnected) && this.cameraNeedsLayout()) {
      this.deferredCamera = ready => { if (ready) this.fit(options); };
      if (this.isConnected) this.syncHostResizeObserver();
      return;
    }
    if (
      !this.d3 ||
      !this.zoomedEl ||
      !this.zoomBehavior ||
      !this.simNodes.length
    )
      return;
    const padding = finiteRange(options?.padding ?? 24, 24, 0);
    void this.tweenCamera(() => {
      const fitPoints: Array<{ x: number; y: number }> = [];
      for (const n of this.simNodes) {
        const r = this.nodeRadius(n);
        fitPoints.push({ x: (n.x ?? 0) - r, y: (n.y ?? 0) - r });
        fitPoints.push({ x: (n.x ?? 0) + r, y: (n.y ?? 0) + r });
      }
      for (const entry of this.visibleCommunities()) {
        for (const p of this.communityHull(entry.members)) {
          fitPoints.push({ x: p.x - HULL_PADDING, y: p.y - HULL_PADDING });
          fitPoints.push({ x: p.x + HULL_PADDING, y: p.y + HULL_PADDING });
        }
      }
      const box = extent(fitPoints, (point) => point.x, (point) => point.y);
      if (!box) return null;
      const { minX, maxX, minY, maxY } = box;
      const bounds = this.effectiveZoomBounds;
      const transform = fitTransform(
        { minX, minY, maxX, maxY },
        { width: this.safeWidth, height: this.safeHeight },
        padding,
        bounds,
      );
      return this.d3!.zoomIdentity.translate(
        transform.x,
        transform.y
      ).scale(transform.zoom);
    });
  }

  private updateFocusHalo(): void {
    if (!this.focusHaloEl) return;
    const node =
      this.focusNodeId != null
        ? this.simNodeById.get(this.focusNodeId)
        : undefined;
    if (node) {
      this.focusHaloEl.setAttribute('cx', String(node.x ?? 0));
      this.focusHaloEl.setAttribute('cy', String(node.y ?? 0));
      this.focusHaloEl.setAttribute(
        'r',
        String(this.nodeRadius(node) + FOCUS_HALO_PADDING)
      );
      this.focusHaloEl.removeAttribute('hidden');
    } else {
      this.focusHaloEl.setAttribute('hidden', '');
    }
  }

  // ---------------------------------------------------------------------------------------------
  // renderer="canvas": surface setup, DPR/resize watching, scene building, and the static draw.
  // ---------------------------------------------------------------------------------------------

  private setUpCanvasSurface(): void {
    this.canvasCtx = this.canvasEl!.getContext('2d') ?? undefined;
    this.ensureCanvasOwnerRealm();
    // Routed through syncHostResizeObserver(), never watchHostResize() directly: updated() already
    // arms this observer on the first pass (both `renderer` and `fitTo` count as changed there), and
    // a second unconditional observe() re-pays the initial callback -- which in canvas mode is a
    // second markCanvasDirty(). Chromium happened to deliver both before the first update settled;
    // Firefox delivered the duplicate a beat later, where it read as a spurious scene invalidation.
    this.syncHostResizeObserver();
    this.watchCanvasDpr();
    this.canvasTooltipEl =
      (this.renderRoot.querySelector('[part="tooltip"]') as HTMLDivElement) ??
      undefined;
    // bindCanvasPointer() (which owns onCanvasDblClick) is bound BEFORE bindCanvasZoom() -- both
    // end up with a 'dblclick' listener on this same <canvas>, and d3-zoom's own default
    // double-click-to-zoom-in handler calls stopImmediatePropagation() unconditionally (see
    // onCanvasDblClick()'s own comment). Registering first means onCanvasDblClick() runs first and
    // gets the chance to itself stop the event (only when it actually hit a node) before d3-zoom's
    // handler would otherwise suppress it from ever being observed at all.
    this.bindCanvasPointer();
    this.bindCanvasZoom();
  }

  private ensureCanvasOwnerRealm(): void {
    const ownerDocument = this.ownerDocument;
    if (this.edgeLabelMeasureCanvas?.ownerDocument !== ownerDocument) {
      this.edgeLabelMeasureCanvas = undefined;
      this.edgeLabelMeasureCtx = undefined;
      this.edgeLabelWidthCache.clear();
    }
    if (!this.pickCanvas && this.renderer !== 'canvas') return;
    if (this.pickCanvas?.ownerDocument === ownerDocument) return;
    this.pickCanvas = ownerDocument.createElement('canvas');
    this.pickCtx = this.pickCanvas.getContext('2d', {
      willReadFrequently: true,
    });
    this.pickDirty = true;
  }

  private syncHostResizeObserver(): void {
    if (this.view !== '2d' || (this.renderer !== 'canvas' && this.fitTo !== 'container' && !this.deferredCamera)) {
      this.hostResizeObserver?.disconnect();
      this.hostResizeObserver = undefined;
      this.hostResizeObserverDocument = undefined;
      return;
    }
    // Keep the existing measurement when a renderer switch still needs the observer.
    if (
      this.hostResizeObserver &&
      this.hostResizeObserverDocument === this.ownerDocument
    )
      return;
    this.watchHostResize();
  }

  /** The raw arm. Only `syncHostResizeObserver()` may call this -- every other caller must go
   *  through that gate so an already-correct instance is kept instead of rebuilt. */
  private watchHostResize(): void {
    // Re-arming replaces the observer instance -- disconnect the previous one first, or a
    // canvas -> svg -> canvas renderer round trip leaves an orphaned observer still watching the
    // host (disconnectedCallback only ever cleans up whichever instance is current).
    this.hostResizeObserver?.disconnect();
    const ResizeObserverCtor = this.ownerWindow?.ResizeObserver;
    if (!ResizeObserverCtor) {
      this.hostResizeObserver = undefined;
      this.hostResizeObserverDocument = undefined;
      return;
    }
    this.hostResizeObserver = new ResizeObserverCtor((entries) => {
      // Exactly one element is observed, so a callback carries exactly one entry; indexing from
      // the end (rather than [0]) is only defensive, and both reach the same single box.
      const box = entries[entries.length - 1]?.contentRect;
      if (this.fitTo === 'container' && box)
        this.recordContainerSize(box.width, box.height);
      // Gated, not unconditional: this observer is now armed in svg mode too, and from the first
      // update in canvas mode -- before the lazily imported d3 has resolved there is no <canvas>
      // in the tree at all. Marking a canvas that isn't rendered dirty would schedule pointless
      // frames forever in the first case and, in the second, discard the cached scene for a
      // surface that does not exist; `applyCanvasInteractions()` marks it dirty the moment it
      // does. `canvasEl` is a live @query, so this tracks the rendered tree rather than a flag.
      if (this.renderer === 'canvas' && this.canvasEl) this.markCanvasDirty();
      // Unconditional: an empty or not-yet-drawn graph binds no zoom surface, and a deferred camera
      // call must still settle (to false) once the host becomes measurable.
      this.resumeMeasuredCamera();
    });
    this.hostResizeObserverDocument = this.ownerDocument;
    this.hostResizeObserver.observe(this);
  }

  private watchCanvasDpr(): void {
    this.stopCanvasDpr?.();
    this.stopCanvasDpr = watchDevicePixelRatio(this.ownerDocument.defaultView, () => this.markCanvasDirty());
  }

  private markCanvasDirty(): void {
    this.canvasScene = undefined;
    this.pickDirty = true;
    this.scheduleCanvasDraw();
  }

  /** The camera-only sibling of `markCanvasDirty()`: a pan/zoom moves the camera but leaves every
   *  world-space scene value (positions, colors, labels) untouched, so the cached `canvasScene`
   *  stays valid and only needs redrawing under the new transform. The pick canvas bakes the
   *  camera transform into its pixels, though, so it still needs a redraw before the next hit
   *  test. */
  private markCanvasCameraDirty(): void {
    this.pickDirty = true;
    this.scheduleCanvasDraw();
  }

  private scheduleCanvasDraw(): void {
    if (this.view !== '2d') return;
    // Gate world, camera and keyboard-focus redraws here rather than at every call site. This is
    // the single choke point every canvas redraw request funnels through. Remembers the request
    // instead of dropping it, so the connectedCallback() IntersectionObserver above can issue
    // exactly one catch-up draw once this becomes visible again.
    if (!this.visible) {
      this.canvasDrawPending = true;
      return;
    }
    if (this.canvasDrawFrame.pending || !this.ownerWindow) return;
    this.canvasDrawFrame.schedule(() => this.drawCanvas());
  }

  /** Resolves every accepted CSS color through the live cascade before it reaches Canvas 2D.
   * Canvas does not consistently accept CSS-wide keywords, custom properties, or newer color
   * functions even when the style engine does. A shadow child inherits the same host tokens and
   * `color` as the rendered graph, so its computed `color` is the concrete, canvas-safe value. */
  private resolveCssColorWithProbe(value: string, probe: HTMLElement): string {
    const cached = this.resolvedCssColorCache.get(value);
    if (cached !== undefined) return cached;
    probe.style.color = '';
    probe.style.color = value;
    const resolved = this.ownerWindow?.getComputedStyle(probe).color.trim();
    const result = resolved || this.computedStyle().color || 'transparent';
    this.resolvedCssColorCache.set(value, result);
    return result;
  }

  private createCanvasColorProbe(): HTMLElement {
    const probe = this.ownerDocument.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.position = 'absolute';
    probe.style.inlineSize = '0';
    probe.style.blockSize = '0';
    probe.style.overflow = 'hidden';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    this.renderRoot.append(probe);
    return probe;
  }

  /** Adds the probe only on a cache miss, so a per-tick scene rebuild mutates no DOM. */
  private withCanvasColorResolver<T>(
    callback: (resolve: (value: string) => string) => T
  ): T {
    let probe: HTMLElement | undefined;
    try {
      return callback((value) => {
        const cached = this.resolvedCssColorCache.get(value);
        if (cached !== undefined) return cached;
        probe ??= this.createCanvasColorProbe();
        return this.resolveCssColorWithProbe(value, probe);
      });
    } finally {
      probe?.remove();
    }
  }

  private canvasNodesById = new Map<string, CanvasScene['nodes'][number]>();
  private canvasLinksById = new Map<string, CanvasScene['links'][number]>();
  private canvasLabelNodes: SimNode[] = [];
  private canvasExpandableNodes: SimNode[] = [];

  private refreshCanvasGeometry(scene: CanvasScene): void {
    for (let i = 0; i < this.simNodes.length; i++) {
      const node = this.simNodes[i]!;
      scene.nodes[i]!.x = node.x ?? 0;
      scene.nodes[i]!.y = node.y ?? 0;
    }
    for (let i = 0; i < this.simLinks.length; i++)
      Object.assign(scene.links[i]!, this.linkCoordinates(this.simLinks[i]!));
    for (let i = 0; i < this.canvasLabelNodes.length; i++) {
      const node = this.canvasLabelNodes[i]!;
      scene.nodeLabels[i]!.x = (node.x ?? 0) + this.nodeRadius(node) + 2;
      scene.nodeLabels[i]!.y = node.y ?? 0;
    }
    for (let i = 0; i < this.canvasExpandableNodes.length; i++) {
      const node = this.canvasExpandableNodes[i]!;
      const indicator = scene.expandIndicators![i]!;
      indicator.x = node.x ?? 0;
      indicator.y = node.y ?? 0;
    }
    const communities = this.visibleCommunities();
    for (let i = 0; i < communities.length; i++)
      scene.hulls[i]!.d = hullPathD(this.communityHull(communities[i]!.members));
    const focus = this.focusNodeId == null ? undefined : this.simNodeById.get(this.focusNodeId);
    if (focus && scene.focusHalo) {
      scene.focusHalo.x = focus.x ?? 0;
      scene.focusHalo.y = focus.y ?? 0;
    }
    // Edge label visibility depends on the current edge length, while its paint does not.
    scene.edgeLabels.length = 0;
    if (this.withEdgeLabels && this.canvasCamera.k >= this.safeEdgeLabelMinZoom) {
      for (const link of this.simLinks) {
        const label = ownGraphText(link, 'label');
        if (!label) continue;
        const coordinates = this.linkCoordinates(link);
        if (this.edgeLabelWidth(label) > Math.hypot(coordinates.x2 - coordinates.x1,
          coordinates.y2 - coordinates.y1) * EDGE_LABEL_LENGTH_GATE_RATIO) continue;
        scene.edgeLabels.push({ ...this.edgeLabelPosition(link), text: label });
      }
    }
  }

  private buildCanvasScene(cs: CSSStyleDeclaration): CanvasScene {
    this.canvasLabelNodes = this.simNodes.filter((node) => Boolean(ownGraphText(node, 'label')));
    this.canvasExpandableNodes = this.simNodes.filter((node) => node.expandable);
    return this.withCanvasColorResolver((resolveColor) => {
      const hullFillDefault =
        cs.getPropertyValue('--lr-graph-hull-fill').trim() ||
        cs.getPropertyValue('--lr-color-brand').trim();
      const hulls = this.visibleCommunities().map((entry) => ({
        d: hullPathD(this.communityHull(entry.members)),
        fill: resolveColor(
          sanitizeNodeColor(entry.community.color) ?? hullFillDefault
        ),
      }));
      const linkColorDefault =
        cs.getPropertyValue('--lr-graph-edge-color').trim() ||
        cs.getPropertyValue('--lr-color-border').trim();
      const links = this.simLinks.map((l) => {
        const coords = this.linkCoordinates(l);
        const own = sanitizeNodeColor(l.color);
        return {
          x1: coords.x1,
          y1: coords.y1,
          x2: coords.x2,
          y2: coords.y2,
          color: resolveColor(own ?? linkColorDefault),
          width: this.safeLinkWidth(l),
          dash: admittedLinkDash(l.dash),
          directed: l.directed,
          selected: this.isSelected('link', this.linkKey(l)),
          dimmed: this.isDimmed('link', this.linkKey(l)),
        };
      });
      const edgeLabels =
        this.withEdgeLabels && this.canvasCamera.k >= this.safeEdgeLabelMinZoom
          ? this.simLinks.flatMap((l) => {
              const label = ownGraphText(l, 'label');
              if (!label) return [];
              const pos = this.edgeLabelPosition(l);
              const coords = this.linkCoordinates(l);
              const edgeLength = Math.hypot(
                coords.x2 - coords.x1,
                coords.y2 - coords.y1
              );
              const tooLong =
                this.edgeLabelWidth(label) >
                edgeLength * EDGE_LABEL_LENGTH_GATE_RATIO;
              return tooLong ? [] : [{ x: pos.x, y: pos.y, text: label }];
            })
          : [];
      const nodeFillDefault =
        cs.getPropertyValue('--lr-graph-node-fill').trim() ||
        cs.getPropertyValue('--lr-color-brand').trim();
      const nodes = this.simNodes.map((n) => {
        const fill = this.nodeFill(n);
        return {
          x: n.x ?? 0,
          y: n.y ?? 0,
          r: this.nodeRadius(n),
          shape: this.nodeShape(n),
          fill: resolveColor(fill ?? nodeFillDefault),
          selected: this.isSelected('node', n.id),
          dimmed: this.isDimmed('node', n.id),
        };
      });
      const nodeLabels = this.simNodes.flatMap((n) => {
        const label = ownGraphText(n, 'label');
        return label
          ? [
              {
                x: (n.x ?? 0) + this.nodeRadius(n) + 2,
                y: n.y ?? 0,
                text: label,
              },
            ]
          : [];
      });
      const expandIndicators = this.simNodes
        .filter((n) => n.expandable)
        .map((n) => ({ x: n.x ?? 0, y: n.y ?? 0, r: this.nodeRadius(n) }));
      const focusNode =
        this.focusNodeId != null
          ? this.simNodeById.get(this.focusNodeId)
          : undefined;
      const scene: CanvasScene = {
        hulls,
        links,
        edgeLabels,
        nodes,
        nodeLabels,
        expandIndicators,
        focusHalo: focusNode
          ? {
              x: focusNode.x ?? 0,
              y: focusNode.y ?? 0,
              r: this.nodeRadius(focusNode) + FOCUS_HALO_PADDING,
            }
          : undefined,
        showNodeLabels: this.canvasNodeLabelsVisible(),
        haloColor: resolveColor(
          this.ownerWindow?.matchMedia?.('(forced-colors: active)').matches
            ? 'CanvasText'
            : cs.getPropertyValue('--lr-graph-focus-halo-color').trim() ||
                cs.getPropertyValue('--lr-color-brand').trim()
        ),
        selectedColor: resolveColor(
          cs.getPropertyValue('--lr-graph-selected-color').trim() ||
            cs.getPropertyValue('--lr-color-success').trim()
        ),
        dimmedOpacity: (() => {
          const value = Number(
            cs.getPropertyValue('--lr-graph-dimmed-opacity').trim()
          );
          return Number.isFinite(value)
            ? Math.min(1, Math.max(0, value))
            : 0.35;
        })(),
        hullOpacity: (() => {
          const value = Number(
            cs.getPropertyValue('--lr-graph-hull-opacity').trim()
          );
          return Number.isFinite(value)
            ? Math.min(1, Math.max(0, value))
            : 0.12;
        })(),
        labelColor: resolveColor(cs.getPropertyValue('--lr-color-text').trim()),
        labelHaloColor: resolveColor(
          cs.getPropertyValue('--lr-graph-edge-label-halo').trim() ||
            cs.getPropertyValue('--lr-color-surface').trim()
        ),
        expandBadgeFill: resolveColor(
          cs.getPropertyValue('--lr-color-surface').trim()
        ),
        expandBadgeStroke: resolveColor(
          cs.getPropertyValue('--lr-color-border-strong').trim()
        ),
        font: `${this.edgeLabelFontPx()}px ${
          cs.getPropertyValue('--lr-font').trim() || 'sans-serif'
        }`,
        borderWidths: (['thin', 'medium', 'thick'] as const).map(
          (size, index) =>
            resolveCssTokenLength(cs.getPropertyValue(`--lr-border-width-${size}`).trim(), {
              host: this,
            }) ?? index + 1
        ) as [number, number, number],
      };
      this.canvasNodesById = new Map(this.simNodes.map((node, index) => [node.id, scene.nodes[index]!]));
      this.canvasLinksById = new Map(this.simLinks.map((link, index) => [this.linkKey(link), scene.links[index]!]));
      this.updateCanvasFocus(scene);
      return scene;
    });
  }

  private updateCanvasFocus(scene: CanvasScene): void {
    const focused = shadowFocusTarget(this)?.getAttribute('part') === 'cursor-item';
    const index = focused ? this.normalizedGraphItem() : -1;
    const node = index >= 0 && index < this.linkIndexBase()
      ? this.simNodes[index] : undefined;
    const link = index >= this.linkIndexBase() && index < this.communityIndexBase()
      ? this.navigableLinks()[index - this.linkIndexBase()] : undefined;
    const community = index >= this.communityIndexBase()
      ? this.visibleCommunities()[index - this.communityIndexBase()] : undefined;
    scene.keyboardFocusRing = node
      ? { x: node.x ?? 0, y: node.y ?? 0, r: this.nodeRadius(node) + 4 } : undefined;
    scene.keyboardFocusLink = link
      ? { ...this.linkCoordinates(link), width: this.safeLinkWidth(link) } : undefined;
    scene.keyboardFocusHull = community
      ? { d: hullPathD(this.communityHull(community.members)) } : undefined;
  }

  private drawCanvas(): void {
    if (!this.canvasEl || !this.canvasCtx) return;
    const dpr = this.ownerWindow?.devicePixelRatio || 1;
    const w = this.canvasEl.clientWidth || this.safeWidth;
    const h = this.canvasEl.clientHeight || this.safeHeight;
    const allocation = resolveBoundedCanvasAllocation({
      cssWidth: w, cssHeight: h, desiredScale: dpr, maxDimension: 16_384, maxPixels: 16_777_216,
    });
    if (this.canvasEl.width !== allocation.pixelWidth || this.canvasEl.height !== allocation.pixelHeight) {
      this.canvasEl.width = allocation.pixelWidth;
      this.canvasEl.height = allocation.pixelHeight;
      // The picking surface mirrors this backing store; a resize the observer has not reported yet
      // must not leave hit testing on the previous size.
      this.pickDirty = true;
    }
    const ctx = this.canvasCtx;
    ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // Reuse the cached scene for a camera-only repaint; rebuild when it was invalidated
    // (markCanvasDirty()) or when the camera crossed one of the two label-visibility zoom gates
    // the scene bakes in (see canvasSceneHasEdgeLabels' doc).
    const edgeLabelsVisible =
      this.withEdgeLabels && this.canvasCamera.k >= this.safeEdgeLabelMinZoom;
    const nodeLabelsVisible = this.canvasNodeLabelsVisible();
    if (
      !this.canvasScene ||
      this.canvasScene.showNodeLabels !== nodeLabelsVisible ||
      this.canvasSceneHasEdgeLabels !== edgeLabelsVisible
    ) {
      this.canvasScene = this.buildCanvasScene(this.computedStyle());
      this.canvasSceneHasEdgeLabels = edgeLabelsVisible;
    }
    this.updateCanvasFocus(this.canvasScene);
    drawGraphScene(ctx, this.canvasCamera, this.canvasScene, { width: w, height: h });
  }

  // ---------------------------------------------------------------------------------------------
  // renderer="canvas": color-picking hit-testing, pointer interaction, and the hover tooltip.
  // ---------------------------------------------------------------------------------------------

  private rebuildPickItems(): void {
    this.pickItems = [
      ...this.visibleCommunities().map((entry) => ({
        kind: 'hull' as const,
        entry,
      })),
      ...this.navigableLinks().map((link) => ({ kind: 'link' as const, link })),
      ...this.simNodes.map((node) => ({ kind: 'node' as const, node })),
    ];
  }

  private redrawPickCanvas(): void {
    if (!this.pickCtx || !this.canvasEl || !this.pickCanvas) return;
    if (
      this.pickCanvas.width !== this.canvasEl.width ||
      this.pickCanvas.height !== this.canvasEl.height
    ) {
      this.pickCanvas.width = this.canvasEl.width;
      this.pickCanvas.height = this.canvasEl.height;
    }
    this.rebuildPickItems();
    const scaleX = this.pickCanvas.width / (this.canvasEl.clientWidth || this.safeWidth);
    const scaleY = this.pickCanvas.height / (this.canvasEl.clientHeight || this.safeHeight);
    this.pickCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    drawPickingScene(this.pickCtx, this.canvasCamera, {
      hulls: this.pickItems
        .filter(
          (
            i
          ): i is Extract<(typeof this.pickItems)[number], { kind: 'hull' }> =>
            i.kind === 'hull'
        )
        .map((i) => ({ d: hullPathD(this.communityHull(i.entry.members)) })),
      links: this.pickItems
        .filter(
          (
            i
          ): i is Extract<(typeof this.pickItems)[number], { kind: 'link' }> =>
            i.kind === 'link'
        )
        .map((i) => {
          const c = this.linkCoordinates(i.link);
          return {
            x1: c.x1,
            y1: c.y1,
            x2: c.x2,
            y2: c.y2,
            width: this.safeLinkWidth(i.link),
          };
        }),
      nodes: this.pickItems
        .filter(
          (
            i
          ): i is Extract<(typeof this.pickItems)[number], { kind: 'node' }> =>
            i.kind === 'node'
        )
        .map((i) => ({
          x: i.node.x ?? 0,
          y: i.node.y ?? 0,
          r: this.nodeRadius(i.node) + 2,
          shape: this.nodeShape(i.node),
        })),
    });
    this.pickDirty = false;
  }

  private hitTest(
    clientX: number,
    clientY: number
  ): (typeof this.pickItems)[number] | undefined {
    if (!this.canvasEl || !this.pickCtx) return undefined;
    const rect = this.canvasEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return undefined;
    if (this.pickDirty) this.redrawPickCanvas();
    const px = Math.round((clientX - rect.left) * this.pickCtx.canvas.width / rect.width);
    const py = Math.round((clientY - rect.top) * this.pickCtx.canvas.height / rect.height);
    if (
      px < 0 ||
      py < 0 ||
      px >= this.pickCtx.canvas.width ||
      py >= this.pickCtx.canvas.height
    )
      return undefined;
    const data = this.pickCtx.getImageData(px, py, 1, 1).data;
    const index = pickColorToIndex(data[0]!, data[1]!, data[2]!);
    return index >= 0 ? this.pickItems[index] : undefined;
  }

  private bindCanvasZoom(): void {
    if (!this.d3 || !this.canvasEl) return;
    // A fresh <canvas> starts at d3-zoom's identity: mirror its own transform rather than carrying
    // the camera of a surface a renderer or view switch replaced.
    const transform = this.d3.zoomTransform(this.canvasEl);
    this.canvasCamera = { k: transform.k, x: transform.x, y: transform.y };
    const bounds = this.effectiveZoomBounds;
    const zoomBehavior = this.d3
      .zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([bounds.min, bounds.max])
      .on('start', () => {
        // Same self-triggered-echo guard as the svg zoom bind's own 'start' handler above (see its
        // comment) -- a camera tween's per-frame applyZoomTransform() call fires this synchronously,
        // and without the guard cancelCameraTween() here would cancel that very tween on its own
        // first frame.
        if (this.isApplyingZoomTransform) return;
        this.isPanning = true;
        this.cancelCameraTween();
      })
      .on('zoom', (event) => {
        this.canvasCamera = {
          k: event.transform.k,
          x: event.transform.x,
          y: event.transform.y,
        };
        this.markCanvasCameraDirty();
        this.scheduleViewportChange();
      })
      .on('end', () => {
        this.isPanning = false;
      });
    // The node drag and d3-zoom share this one <canvas>: a press that onCanvasPointerDown() (bound
    // first, and pointer events precede their mouse/touch compatibility events) already claimed for
    // a node must not also start a pan. Wheel and double-click keep d3-zoom's default admission.
    zoomBehavior.filter?.((event) => {
      if (this.canvasDragNode && (event.type === 'mousedown' || event.type === 'touchstart')) return false;
      return (!event.ctrlKey || event.type === 'wheel') && !event.button;
    });
    this.zoomBehavior = zoomBehavior as unknown as typeof this.zoomBehavior;
    this.d3
      .select<HTMLCanvasElement, unknown>(this.canvasEl)
      .call(zoomBehavior);
  }

  private bindCanvasPointer(): void {
    const canvas = this.canvasEl!;
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('pointerup', this.onCanvasPointerUp);
    canvas.addEventListener('pointercancel', this.onCanvasPointerCancel);
    canvas.addEventListener(
      'lostpointercapture',
      this.onCanvasLostPointerCapture
    );
    canvas.addEventListener('pointerleave', this.onCanvasPointerLeave);
    canvas.addEventListener('dblclick', this.onCanvasDblClick);
  }

  private onCanvasPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return; // primary button only, matching native `click`'s own semantics
    this.canvasPointerDownAt = { x: e.clientX, y: e.clientY };
    this.canvasPointerDownId = e.pointerId;
    if (this.layout === 'layered') return; // drag disabled in layered mode, same as svg mode
    const hit = this.hitTest(e.clientX, e.clientY);
    if (hit?.kind === 'node') {
      // A node drag is a user camera gesture too: like a pan, it ends any camera tween, which
      // would otherwise keep re-framing the node under the pointer.
      this.cancelCameraTween();
      this.canvasDragNode = hit.node;
      this.canvasPointerId = e.pointerId;
      capturePointer(this.canvasEl!, e.pointerId);
      hit.node.fx = hit.node.x;
      hit.node.fy = hit.node.y;
      this.simulation?.alphaTarget(0.3).restart();
    }
  };

  private onCanvasPointerMove = (e: PointerEvent): void => {
    if (this.canvasDragNode && this.canvasPointerId === e.pointerId) {
      this.pendingCanvasDrag = { x: e.clientX, y: e.clientY };
      if (!this.canvasDragFrame.pending) this.canvasDragFrame.schedule(() => this.flushCanvasDrag());
      return;
    }
    // Coalesce hover hit-testing to one per animation frame (see pendingHover's doc) -- only the
    // latest position matters, and running the readback-per-pointermove would multiply the cost
    // by however many moves the browser delivers between paints.
    this.pendingHover = { x: e.clientX, y: e.clientY };
    if (this.hoverFrame.pending) return;
    this.hoverFrame.schedule(() => {
      const pending = this.pendingHover;
      this.pendingHover = undefined;
      if (!pending) return;
      if (this.canvasHoverSuppressed()) return;
      // While the force simulation is still ticking, every tick invalidates the pick canvas, so
      // resolving hover here would re-render the full offscreen picking scene once per frame on
      // top of the per-tick visible redraw -- and the result would be stale a frame later anyway,
      // since positions are still moving. Defer hover resolution until the layout settles; the
      // next pointermove after that picks it up.
      if (this.pickDirty && this.simulationIsTicking()) return;
      const hit = this.hitTest(pending.x, pending.y);
      this.updateCanvasTooltip(hit, pending.x, pending.y);
      this.updateCanvasHover(hit);
    });
  };

  /** `alpha` decays toward `alphaMin` and d3-force stops its internal timer once it crosses below
   *  it, so `alpha > alphaMin` mirrors the simulation's own running condition -- including a drag's
   *  `alphaTarget(0.3)` reheat, and correctly excluding a seeded/reduced-motion graph whose settle
   *  loop already converged synchronously. */
  private simulationIsTicking(): boolean {
    return (
      this.simulation != null &&
      this.simulation.alpha() > this.simulation.alphaMin()
    );
  }

  private onCanvasPointerUp = (e: PointerEvent): void => {
    // Starting a drag on a node (onCanvasPointerDown) and ending it here without ever crossing the
    // move-distance threshold below is exactly a plain click -- release the drag state first, but
    // keep going into the same click-vs-drag distance check every pointerup goes through, instead
    // of returning early and silently swallowing the click. This mirrors svg mode, where a plain
    // click on a node fires both d3-drag's own start/end (a no-op, since fx/fy never actually
    // moved) and the browser's native `click` event -- the two aren't mutually exclusive there
    // either.
    this.finishCanvasNodeDrag(e.pointerId);
    const down = this.takeCanvasPointerDown(e.pointerId);
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // a pan/drag gesture, not a click
    const hit = this.hitTest(e.clientX, e.clientY);
    if (!hit) {
      this.clearSelection();
      return;
    }
    if (hit.kind === 'node') this.onNodeClick(hit.node, e);
    else if (hit.kind === 'link') this.onLinkClick(hit.link, e);
    else this.onCommunityClick(hit.entry.community);
  };

  private flushCanvasDrag(redraw = true): void {
    this.canvasDragFrame.cancel();
    const pending = this.pendingCanvasDrag;
    this.pendingCanvasDrag = undefined;
    if (!pending || !redraw || !this.isConnected || !this.canvasEl) return;
    const node = this.canvasDragNode && this.simNodeById.get(this.canvasDragNode.id);
    if (!node) return;
    const point = this.canvasLayoutPoint(pending.x, pending.y);
    node.fx = (point.x - this.canvasCamera.x) / this.canvasCamera.k;
    node.fy = (point.y - this.canvasCamera.y) / this.canvasCamera.k;
    this.markCanvasCameraDirty();
  }

  /** A viewport point as canvas layout pixels (the camera's space): the offset from the canvas's
   *  visual box divided by any ancestor transform scale, from one geometry read. */
  private canvasLayoutPoint(clientX: number, clientY: number): { x: number; y: number } {
    const canvas = this.canvasEl!;
    const rect = canvas.getBoundingClientRect();
    const axis = (visual: number, layout: number) => {
      const scale = visual / layout;
      return layout > 0 && Number.isFinite(scale) && scale > 0 ? scale : 1;
    };
    return {
      x: (clientX - rect.left) / axis(rect.width, canvas.offsetWidth),
      y: (clientY - rect.top) / axis(rect.height, canvas.offsetHeight),
    };
  }

  /** Releases the force pin and capture belonging to one active canvas node drag. Pointer state is
   *  cleared before `releasePointerCapture()` because that call may synchronously dispatch
   *  `lostpointercapture`; the resulting handler then observes an already-finished gesture. */
  private finishCanvasNodeDrag(
    pointerId?: number,
    releaseCapture = true,
    redraw = true
  ): void {
    const activePointerId = this.canvasPointerId;
    if (
      activePointerId == null ||
      (pointerId != null && pointerId !== activePointerId)
    )
      return;

    this.flushCanvasDrag(redraw);
    const node = this.canvasDragNode && this.simNodeById.get(this.canvasDragNode.id);
    this.canvasDragNode = undefined;
    this.canvasPointerId = undefined;
    this.simulation?.alphaTarget(0);
    if (node) {
      if (redraw && this.isConnected && node.fx != null && node.fy != null) {
        node.x = node.fx; node.y = node.fy;
        node.vx = 0; node.vy = 0;
        const position = this.lastPositionById.get(node.id);
        if (position) { position.x = node.x; position.y = node.y; }
      }
      node.fx = null;
      node.fy = null;
    }

    if (releaseCapture && this.canvasEl) releasePointer(this.canvasEl, activePointerId);

    if (redraw) this.markCanvasDirty();
    else {
      this.canvasScene = undefined;
      this.pickDirty = true;
    }
  }

  private takeCanvasPointerDown(
    pointerId?: number
  ): { x: number; y: number } | undefined {
    if (pointerId != null && this.canvasPointerDownId !== pointerId)
      return undefined;
    const down = this.canvasPointerDownAt;
    this.canvasPointerDownAt = undefined;
    this.canvasPointerDownId = undefined;
    return down;
  }

  private onCanvasPointerCancel = (e: PointerEvent): void => {
    this.finishCanvasNodeDrag(e.pointerId);
    this.takeCanvasPointerDown(e.pointerId);
  };

  private onCanvasLostPointerCapture = (e: PointerEvent): void => {
    this.finishCanvasNodeDrag(e.pointerId, false);
    this.takeCanvasPointerDown(e.pointerId);
  };

  private onCanvasPointerLeave = (): void => {
    // Drop any coalesced hover still waiting on its frame -- letting it run after the pointer
    // already left would re-show the tooltip this handler is about to hide.
    this.pendingHover = undefined;
    this.hoverFrame.cancel();
    this.updateCanvasTooltip(undefined, 0, 0);
    if (this.canvasHoverSuppressed()) this.canvasHover = undefined;
    else this.updateCanvasHover(undefined);
  };

  private canvasHoverSuppressed(): boolean {
    return (
      !!this.canvasDragNode ||
      this.isDragging ||
      this.isPanning ||
      this.isCameraTweening
    );
  }

  private updateCanvasHover(
    hit: (typeof this.pickItems)[number] | undefined
  ): void {
    const next: typeof this.canvasHover =
      hit?.kind === 'node'
        ? { kind: 'node', id: hit.node.id }
        : hit?.kind === 'link'
          ? {
              kind: 'link',
              id: this.linkKey(hit.link),
              detail: this.linkHoverDetail(hit.link),
            }
          : undefined;
    const previous = this.canvasHover;
    if (previous?.kind === next?.kind && previous?.id === next?.id) return;
    // Store the identity before notifying controlled consumers, whose handlers may synchronously
    // remove the graph or change its renderer. Rebuilt pick objects alone are not a transition.
    this.canvasHover = next;
    if (previous?.kind === 'node')
      this.emit('lr-node-leave', { nodeId: previous.id });
    else if (previous?.kind === 'link') this.emitEdgeHover('leave', previous.detail);
    if (
      !this.isConnected ||
      this.renderer !== 'canvas' ||
      this.canvasHover !== next
    )
      return;
    if (next?.kind === 'node') this.emit('lr-node-enter', { nodeId: next.id });
    else if (next?.kind === 'link') this.emitEdgeHover('enter', next.detail);
  }

  private onCanvasDblClick = (e: MouseEvent): void => {
    const hit = this.hitTest(e.clientX, e.clientY);
    const node =
      hit?.kind === 'node'
        ? hit.node
        : this.nodeAtCanvasPoint(e.clientX, e.clientY);
    if (!node) return; // background dblclick still reaches d3-zoom's own zoom-in, same as svg mode
    // d3-zoom's own default double-click-to-zoom-in handler is bound to this identical <canvas>
    // element (not an ancestor, so plain stopPropagation() -- which only blocks *bubbling*, not a
    // sibling listener on the very same target -- would not suppress it). Matches svg mode's own
    // onNodeDblClick(), which stops the equivalent bubble-phase echo on the svg one level up.
    e.stopImmediatePropagation();
    this.emit('lr-node-expand', { nodeId: node.id });
  };

  /** Geometric fallback for dblclick: browsers can deliver the event before the offscreen pick
   * canvas has painted the latest frame, while the simulation coordinates are already current. */
  private nodeAtCanvasPoint(
    clientX: number,
    clientY: number
  ): SimNode | undefined {
    if (!this.canvasEl) return undefined;
    const point = this.canvasLayoutPoint(clientX, clientY);
    const worldX = (point.x - this.canvasCamera.x) / this.canvasCamera.k;
    const worldY = (point.y - this.canvasCamera.y) / this.canvasCamera.k;
    let closest: SimNode | undefined;
    let closestDistance = Infinity;
    for (const node of this.simNodes) {
      const distance = Math.hypot(
        (node.x ?? 0) - worldX,
        (node.y ?? 0) - worldY
      );
      if (
        distance <= this.nodeRadius(node) + 2 / this.canvasCamera.k &&
        distance < closestDistance
      ) {
        closest = node;
        closestDistance = distance;
      }
    }
    return closest;
  }

  private updateCanvasTooltip(
    hit: (typeof this.pickItems)[number] | undefined,
    clientX: number,
    clientY: number
  ): void {
    if (!this.canvasTooltipEl) return;
    if (!hit || hit.kind === 'hull') {
      this.canvasTooltipEl.setAttribute('hidden', '');
      return;
    }
    const rect = this.canvasEl!.getBoundingClientRect();
    this.canvasTooltipEl.textContent =
      hit.kind === 'node'
        ? this.nodeTooltipText(hit.node)
        : this.linkTooltipText(hit.link);
    const scale = layoutScale(this.canvasEl!);
    let left = (clientX - rect.left) / scale.x;
    let top = (clientY - rect.top) / scale.y;
    this.canvasTooltipEl.style.left = `${left}px`;
    this.canvasTooltipEl.style.top = `${top}px`;
    this.canvasTooltipEl.removeAttribute('hidden');
    const tooltipRect = this.canvasTooltipEl.getBoundingClientRect();
    const view = this.ownerWindow;
    if (!view) return;
    const minLeft = Math.max(0, rect.left);
    const maxRight = Math.min(view.innerWidth, rect.right);
    const minTop = Math.max(0, rect.top);
    const maxBottom = Math.min(view.innerHeight, rect.bottom);
    if (tooltipRect.right > maxRight) left -= (tooltipRect.right - maxRight) / scale.x;
    if (tooltipRect.left < minLeft) left += (minLeft - tooltipRect.left) / scale.x;
    if (tooltipRect.bottom > maxBottom) top -= (tooltipRect.bottom - maxBottom) / scale.y;
    if (tooltipRect.top < minTop) top += (minTop - tooltipRect.top) / scale.y;
    this.canvasTooltipEl.style.left = `${left}px`;
    this.canvasTooltipEl.style.top = `${top}px`;
  }

  private isSelected(kind: LyraGraphPickKind, id: string): boolean {
    return identitySet(
      kind === 'node' ? this.selectedNodeIds : this.selectedEdgeIds
    ).has(id);
  }

  /** With selection off, a painted (controlled) selection is still announced, as the current item. */
  private paintedCurrent(kind: LyraGraphPickKind, id: string): 'true' | typeof nothing {
    return this.selectionMode === 'none' && this.isSelected(kind, id) ? 'true' : nothing;
  }

  private isDimmed(kind: LyraGraphPickKind, id: string): boolean {
    return identitySet(
      kind === 'node' ? this.dimmedNodeIds : this.dimmedEdgeIds
    ).has(id);
  }

  private linkKey(link: SimLink): string {
    return graphLinkIdentity(link);
  }

  /** Computes and emits the selection intent for activating `id`; never assigns
   *  `selectedNodeIds`/`selectedEdgeIds` itself -- see the class doc's controlled-selection note. */
  private emitSelectionIntent(
    kind: LyraGraphPickKind,
    id: string,
    toggle: boolean
  ): void {
    if (this.selectionMode === 'none') return;
    const selected = this.isSelected(kind, id);
    const time = this.ownerWindow?.performance.now() ?? 0;
    const repeat =
      this.lastActivation?.id === id &&
      time - this.lastActivation.time <= EXPAND_KEY_INTERVAL_MS;
    this.lastActivation = { id, time };
    if (this.selectionMode === 'single' || !toggle) {
      if (this.selectionMode === 'single' && selected) {
        if (!repeat)
          this.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
        return;
      }
      this.emit(
        'lr-selection-change',
        kind === 'node'
          ? { selectedNodeIds: [id], selectedEdgeIds: [] }
          : { selectedNodeIds: [], selectedEdgeIds: [id] }
      );
      return;
    }
    const selectedNodeIds = canonicalIdentityList(this.selectedNodeIds);
    const selectedLinkIds = canonicalIdentityList(this.selectedEdgeIds);
    const nodeIds =
      kind === 'node'
        ? selected
          ? selectedNodeIds.filter((x) => x !== id)
          : [...selectedNodeIds, id]
        : selectedNodeIds;
    const linkIds =
      kind === 'link'
        ? selected
          ? selectedLinkIds.filter((x) => x !== id)
          : [...selectedLinkIds, id]
        : selectedLinkIds;
    this.emit('lr-selection-change', { selectedNodeIds: nodeIds, selectedEdgeIds: linkIds });
  }

  private clearSelection(): void {
    if (this.selectionMode === 'none') return;
    if (
      !canonicalIdentityList(this.selectedNodeIds).length &&
      !canonicalIdentityList(this.selectedEdgeIds).length
    )
      return;
    this.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
  }

  private explicitRefresh = false;
  private cursorUpdate = false;
  private paintUpdate = true;
  private svgTemplate?: TemplateResult;
  private svgCursorItems: (HTMLElement | SVGElement)[] = [];
  private svgCursorElement?: HTMLElement | SVGElement;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) { this.explicitRefresh = true; this.sourceEpoch = (this.sourceEpoch ?? 0) + 1; this.sourceNavigation = (this.sourceNavigation ?? 0) + 1; }
    if (!this.sourceSyncing && ['sourcePage', 'sourcePageSize'].includes(String(args[0]))) {
      this.sourceNavigation = (this.sourceNavigation ?? 0) + 1;
      const active = activeElementIn(this.shadowRoot);
      const navigator = this.shadowRoot?.querySelector<HTMLElement>('[part="source-navigator"]');
      this.sourceRestoreFocus = navigator ? captureComposedFocusRepair(navigator, navigator) : null;
      this.sourceRestorePager = active === this.shadowRoot?.querySelector(tag('pagination')); this.sourceRestoreOnlyIfLost = false;
    }
    if (args[0] === undefined || ['graphSource', 'sourcePage', 'sourcePageSize'].includes(String(args[0]))) this.syncGraphSource();
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues): void {
    this.syncGraphSource();
    const acceptedScene = this.sourceScene.state.scene;
    const sourceSceneChanged = this.sourceMode && (this.sourceModelScene !== acceptedScene || changed.has('graphSource') || changed.has('nodeTypes') || changed.has('communities'));
    if (sourceSceneChanged) { this.sourceModelScene = acceptedScene; this.sourceModel = undefined; this.sourceModelVersion++; }
    if (this.sourceMode && this.sourcePages.state.result) {
      try { this.assertSourceTotals(this.sourcePages.state.result.summary); } catch (error) { this.sourceBindingError = error; this.sourceModel = undefined; }
      if (this.sourcePage !== this.sourcePages.state.page) {
        this.sourceSyncing = true; this.sourcePage = this.sourcePages.state.page; this.sourceSyncing = false;
        if (this.sourcePageInputs) this.sourcePageInputs = [this.sourcePage, ...this.sourcePageInputs.slice(1)];
      }
    }
    if (this.sourceMode) {
      const records = this.sourcePages.state;
      const recordStatus = this.sourceBindingError || records.error || records.selectionError ? 'error' : records.pending ? 'loading' : 'ready';
      this.announcements.transition('source-records', recordStatus, recordStatus === 'error' ? this.localize('graphSourceRecordsError') : recordStatus === 'loading' ? this.localize('loading') : '');
      const scene = this.sourceScene.state;
      const sceneStatus = this.sourceBindingError || scene.error ? 'error' : scene.pending ? 'loading' : 'ready';
      this.announcements.transition('source-scene', sceneStatus, sceneStatus === 'error' ? this.localize('graphSourceSceneError') : sceneStatus === 'loading' ? this.localize('loading') : '');
    }
    if (this.sourceMode && !this.sourceComposition.profile?.empty && changed.has('view') && this.view !== 'list' && !this.sourceScene.state.scene && !this.sourceScene.state.pending && !this.sourceBindingError)
      void this.sourceScene.request({ mode: 'neighborhood', centerKey: this.sourceCenter, bounds: null, includeKeys: this.sourceKeys });
    if (changed.has('view')) {
      this.spatialGeneration++; this.spatialLoad = undefined;
      if (this.view !== '2d') { this.layeredGeneration++; this.layeredLoad = undefined; }
    }
    if ((this.optionalLoadFailure === 'spatial' && this.view === '2d') ||
      (this.optionalLoadFailure === 'layered' && (this.view !== '2d' || this.layout !== 'layered'))) {
      this.optionalLoadFailure = undefined;
    }
    this.loadFailed = this.view !== '2d'
      ? this.optionalLoadFailure === 'spatial'
      : this.d3LoadFailed || (this.layout === 'layered' && this.optionalLoadFailure === 'layered');
    if (changed.has('layout') && this.layout !== 'layered') {
      this.layeredGeneration++; this.layeredLoad = undefined;
      if (this.view === '2d') this.loading = !this.d3 && !this.loadFailed;
    }
    if (this.view !== '2d' && !this.loadFailed && !this.sourceList) void this.ensureSpatial();
    if (this.view === '2d' && this.layout === 'layered' && !this.loadFailed) void this.ensureLayered();
    super.willUpdate(changed);
    if (changed.has('view') && this.isConnected) {
      if (this.view !== '2d') {
        this.loadGeneration += 1;
        this.simulation?.stop();
        this.cancelCameraTween();
        this.finishCanvasNodeDrag(undefined, true, false);
        this.takeCanvasPointerDown();
        this.isDragging = false;
        this.isPanning = false;
        this.canvasDrawFrame.cancel();
        this.hoverFrame.cancel();
        this.pendingHover = undefined;
        this.canvasHover = undefined;
        // SVG hover belongs to the 2D surface being left; returning starts from no hover.
        this.retireSvgHover();
        this.viewportChangeFrame.cancel();
        this.stopCanvasDpr?.();
        this.stopCanvasDpr = undefined;
        this.intersectionObserver?.disconnect();
        this.intersectionObserver = undefined;
        this.zoomedEl = undefined;
        this.gEl = undefined;
        this.boundNodeEls = new WeakSet();
        this.syncHostResizeObserver();
      } else if (changed.get('view') !== undefined) {
        this.spatial?.disconnect();
        this.connect2d();
        if (this.d3) this.rebuildSimulation();
      }
    }
    if (changed.has('renderer') && changed.get('renderer') !== undefined) {
      this.finishCanvasNodeDrag(undefined, true, false);
      this.takeCanvasPointerDown();
      this.isDragging = false;
      this.isPanning = false;
      if (this.renderer !== 'canvas') {
        // The canvas surface and its per-frame work leave with the renderer; setUpCanvasSurface()
        // re-arms all of it if the canvas returns.
        this.stopCanvasDpr?.();
        this.stopCanvasDpr = undefined;
        this.canvasDrawFrame.cancel();
        this.canvasDrawPending = false;
        this.canvasDragFrame.cancel();
        this.pendingCanvasDrag = undefined;
        this.hoverFrame.cancel();
        this.pendingHover = undefined;
        this.canvasScene = undefined;
      }
    }
    // Blocked columns render only the error part, which waits on no optional module.
    this.loading = this.view === '2d' && !this.loadFailed && !this.graphColumnsBlocked &&
      (!this.d3 || (this.layout === 'layered' && !this.layeredEngine));
    this.announceBlockedColumns();
    // Keeps the rendered host height following the `height` property -- see syncRequestedHeightVar()
    // for why the property it writes is private and why it normalizes `height` itself.
    // measureHostBox() writes it too, so a connect-time measurement never reads an unsized host.
    if (changed.has('height') || changed.has('width')) this.syncRequestedHeightVar();
    // Leaving container mode drops the stale box, so re-opting-in later measures afresh rather
    // than drawing one frame at the size some previous container happened to be. Assigning null
    // over an existing box is itself a reactive change, so updated()'s branch below re-centers
    // back onto the numeric width/height in the same pass.
    if (changed.has('fitTo') && this.fitTo !== 'container')
      this.containerSize = null;
    // Measure synchronously while no usable box is on record -- from willUpdate() rather than
    // updated(), so the very first render already draws at the real size instead of painting the
    // 800x600 fallback and correcting it a frame later (the same reason rebuildSimulation() runs
    // here; see its own note). The observer owns every measurement after this one.
    if (this.fitTo === 'container' && !this.containerSize) this.measureHostBox();
    const cursorOnly = !this.explicitRefresh && changed.size > 0 && [...changed.keys()].every(
      (key) => key === 'activeGraphItem' || key === 'graphLiveText'
    );
    this.paintUpdate = this.explicitRefresh || ![...changed.keys()].every(key => [
      'activeGraphItem', 'graphLiveText', 'selectedNodeIds', 'selectedEdgeIds',
      'dimmedNodeIds', 'dimmedEdgeIds', 'minZoom', 'maxZoom', 'camera', 'focusNodeId', 'selectionMode',
    ].includes(String(key)));
    this.cursorUpdate = cursorOnly;
    if (this.paintUpdate) {
      const geometryOnly = !this.explicitRefresh && [...changed.keys()].every(key =>
        ['width', 'height', 'containerSize', 'fitTo'].includes(String(key)));
      if (geometryOnly) {
        // Numeric color literals cannot depend on container size. Contextual values still
        // resolve again because a size change can alter the inherited CSS cascade.
        for (const value of this.resolvedCssColorCache.keys())
          if (!/^(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%+/-]+\))$/i.test(value))
            this.resolvedCssColorCache.delete(value);
      } else this.resolvedCssColorCache.clear();
    }
    this.explicitRefresh = false;
    // Non-cursor updates get a fresh navigableLinks() result computed at most once (see that cache
    // field's own doc comment for why this can't be gated on graphItemsChanged like the sibling
    // caches below).
    if (this.paintUpdate) this.navigableLinksCache = undefined;
    this.syncGraphHostRole();
    if (!this.isMounting && this.view === '2d' && (changed.has('nodeRenderer') || changed.has('view')) && this.nodeRenderer != null) {
      this.scheduleAfterUpdate(() => { if (this.isConnected && this.view === '2d' && this.nodeRenderer != null) this.announcements.announceAssertive(this.localize('graphCustomNodesUnavailable')); }, 'graph-custom-nodes-unavailable');
    }
    if (!this.isMounting && this.view === '2d' && (changed.has('glow') || changed.has('view')) && this.glow === true) {
      this.scheduleAfterUpdate(() => { if (this.isConnected && this.view === '2d' && this.glow === true) this.announcements.announceAssertive(this.localize('graphGlowUnavailable')); }, 'graph-glow-unavailable');
    }
    if (this.view !== '2d') {
      this.spatial?.prepare();
      if (this.focusNodeId == null) this.lastAppliedFocusNodeId = null;
      else if (!this.sourceMode && this.focusNodeId !== this.lastAppliedFocusNodeId && this.spatial?.focusNode(this.focusNodeId))
        this.lastAppliedFocusNodeId = this.focusNodeId;
      this.isMounting = false;
      return;
    }
    // Gates the mount-time selection announcement below -- selectedNodeIds/selectedEdgeIds both
    // default to `[]`, a non-undefined default, so Lit marks them "changed" on the very first
    // update too. `wasMounting` is captured before flipping the flag so only that first pass is
    // excluded -- mirrors `<lr-branch-picker>`'s identical `isMounting` gate for its own
    // first-update announcement.
    const wasMounting = this.isMounting;
    this.isMounting = false;
    // rebuildSimulation() (re)assigns the simNodes/simLinks reactive
    // properties — doing that from willUpdate() folds them into the render
    // this same update is already about to perform. Doing it from updated()
    // instead would set a reactive property *after* the update completed,
    // which Lit schedules as a whole extra update pass (a dev-mode warning,
    // and pointless work).
    // A fresh but equal `hiddenTypes` list (an inline host binding) is not a structural change.
    const hiddenTypesChanged =
      changed.has('hiddenTypes') &&
      !sameIds(
        canonicalIdentityList((changed.get('hiddenTypes') as string[] | undefined) ?? []),
        canonicalIdentityList(this.hiddenTypes)
      );
    const structureChanged =
      this.d3 &&
      (sourceSceneChanged || changed.has('sourceModelVersion') || (!this.sourceMode && (changed.has('nodes') ||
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
      this.repairGraphItemFocus = this.normalizedGraphItem();
    const previousIndex = this.normalizedGraphItem();
    const previousIdentity = graphItemsChanged
      ? this.graphItemIdentity(previousIndex)
      : undefined;

    if (structureChanged && this.isConnected) {
      this.rebuildSimulation();
      if (this.renderer === 'svg' && this.simNodes.length + this.simLinks.length > 1_000)
        devWarnOnce(
          'lr-graph-svg-scale',
          '<lr-graph>: renderer="svg" draws every node and link as DOM; use renderer="canvas" above about 1,000 of them.'
        );
      const hovered = this.svgHoverNodeId;
      if (hovered != null && !this.simNodeById.has(hovered)) {
        this.svgHoverNodeId = undefined;
        this.emit('lr-node-leave', { nodeId: hovered });
      }
      const hover = this.canvasHover;
      if (
        hover?.kind === 'node' ? !this.simNodeById.has(hover.id)
          : hover?.kind === 'link' && !this.simLinks.some((link) => this.linkKey(link) === hover.id)
      )
        this.updateCanvasHover(undefined);
      // rebuildSimulation() reassigns simLinks -- the unconditional clear at the top of this
      // method already ran before that reassignment (previousIndex above can call
      // navigableLinks() and repopulate the cache from the OLD simLinks), so this needs its own
      // clear rather than relying on that earlier one.
      this.navigableLinksCache = undefined;
    }
    // rebuildSimulation() above always reassigns simNodes, so checking it here (after that call)
    // also catches a nodes/links/hiddenTypes-driven rebuild, not just a direct communities set.
    if (graphItemsChanged) {
      this.visibleCommunitiesCache = undefined;
      const retainedIndex = previousIdentity
        ? this.graphItemIndex(previousIdentity)
        : -1;
      const nextIndex =
        retainedIndex >= 0
          ? retainedIndex
          : this.normalizedGraphItem(previousIndex);
      this.activeGraphItem = nextIndex >= 0 ? nextIndex : 0;
      if (hadGraphItemFocus) {
        this.pendingGraphItemFocus = nextIndex >= 0 ? nextIndex : 'base';
        if (nextIndex >= 0)
          this.graphLiveText = this.graphItemAnnouncement(nextIndex);
      }
    }
    // Same reasoning as rebuildSimulation() above -- assigning graphLiveText from updated() would
    // schedule a whole extra update pass instead of landing in the render this update is already
    // about to perform.
    //
    // Compares values (via sameIds()), not just changed.has(): a host that recomputes
    // `.selectedNodeIds=${...}`/`.selectedEdgeIds=${...}` inline on every render (the ordinary,
    // correct Lit pattern for a controlled prop) hands down a fresh array reference on every
    // unrelated re-render even when the actual selection never changed. Trusting changed.has()
    // alone re-announced "N selected" on every such re-render -- e.g. a live-region assertion
    // count observably doubling whenever this graph's own initial d3 load had already settled
    // (graphAnnouncementsReady) by the time an unrelated host re-render landed.
    // Canonical projections: a duplicate or blank id never counts toward the announced selection,
    // so adding or removing one is not a selection change either.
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
    if (this.loadFailed || this.view !== '2d') this.finishDeferredCamera(false);
    if (this.sourceMode) ensureLazyChildren(this, GRAPH_CHILDREN);
    this.publishSourceComposition();
    if (this.sourceMode && !this.sourcePages.state.pending && this.sourceRestoreFocus) {
      const repair = this.sourceRestoreFocus, onlyIfLost = this.sourceRestoreOnlyIfLost;
      this.sourceRestoreFocus = null; this.sourceRestoreOnlyIfLost = false;
      const target = this.sourceRestorePager
        ? this.renderRoot.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>(tag('pagination'))
        : undefined;
      this.sourceRestorePager = false;
      if (target) {
        const current = this.sourceAuthority();
        void target.updateComplete.then(() => { if (current()) applyComposedFocusRepair(repair, target); });
      } else if (!onlyIfLost || !repair.activeElement.isConnected || activeElementIn(this.shadowRoot) !== repair.activeElement) applyComposedFocusRepair(repair, [
        this.renderRoot.querySelector<HTMLElement>('[data-source-key]'),
        this.renderRoot.querySelector<HTMLElement>('[part="source-navigator"]'),
      ]);
    }
    if (this.sourceMode && this.focusNodeId && this.focusNodeId !== this.lastAppliedFocusNodeId && (!this.loading || this.view !== '2d')) {
      this.scheduleAfterUpdate(() => {
        const id = this.focusNodeId;
        if (this.sourceMode && id && id !== this.lastAppliedFocusNodeId && (!this.loading || this.view !== '2d')) {
          this.lastAppliedFocusNodeId = id;
          void this.focusNode(id);
        }
      }, 'graph-source-focus');
    }
    if (!this.isConnected) {
      for (const [key, previous] of changed)
        if (!this.detachedGraphChanges.has(key)) this.detachedGraphChanges.set(key, previous);
      return;
    }
    if (this.view !== '2d') {
      this.setAttribute('aria-busy', 'false');
      this.spatial?.update(this.paintUpdate);
      return;
    }
    this.setAttribute('aria-busy', String(this.loading));

    const announceGraphText =
      this.graphAnnouncementsReady &&
      changed.has('graphLiveText') &&
      this.graphLiveText !== '';
    if (!this.loading && !this.loadFailed) this.graphAnnouncementsReady = true;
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

    // Before the `!this.d3` bail below: the observer is what delivers the measurements
    // fitTo="container" needs, and a consumer can flip `fitTo`/`renderer` while the optional d3
    // peer is still loading (or missing entirely).
    if (changed.has('fitTo') || changed.has('renderer'))
      this.syncHostResizeObserver();

    if (!this.d3) return;
    if (
      !changed.has('nodes') &&
      !changed.has('edges') &&
      !changed.has('hiddenTypes')
    ) {
      // These two branches are independent (not else-if): a consumer can set
      // width/height and chargeStrength/edgeDistance in the same reactive
      // update batch, and both retunes must apply — not just whichever branch
      // happens to come first.
      // `containerSize` joins width/height here as the third input to the same drawing space:
      // under fitTo="container" a resize must move the centering force exactly as an explicit
      // width/height assignment does -- and, just as deliberately, must NOT rebuild the
      // simulation, so every settled position survives the resize.
      if (
        changed.has('width') ||
        changed.has('height') ||
        changed.has('containerSize') ||
        changed.has('fitTo')
      ) {
        this.simulation?.force(
          'center',
          this.d3.forceCenter(this.safeWidth / 2, this.safeHeight / 2)
        );
        this.simulation?.alpha(0.1).restart();
      }
      if (changed.has('chargeStrength') || changed.has('edgeDistance')) {
        // Without this branch, chargeStrength/edgeDistance only took effect
        // the next time nodes/links also changed (rebuildSimulation() reads
        // them fresh) — retune the already-created force objects in place
        // instead of rebuilding the whole simulation.
        if (changed.has('chargeStrength'))
          this.chargeForce?.strength(this.safeChargeStrength);
        if (changed.has('edgeDistance'))
          this.linkForce?.distance(this.safeLinkDistance);
        this.simulation?.alpha(0.3).restart();
      }
    }
    // simNodes/simLinks only ever change once per structural rebuild (see
    // rebuildSimulation()'s doc comment) — never on a tick — so gating the
    // node/link querySelectorAll scan on that is equivalent to "structurally
    // changed" without needing a separate flag.
    this.applyInteractions(changed);
    const cursorOnly = this.cursorUpdate;
    if (this.renderer === 'svg') {
      if (!cursorOnly) {
        this.svgCursorItems = [
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="node"]'),
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="link"][tabindex]'),
          ...this.renderRoot.querySelectorAll<SVGElement>('[part="hull"]'),
        ];
      }
      const next = this.svgCursorItems[this.normalizedGraphItem()];
      if (this.svgCursorElement !== next) this.svgCursorElement?.setAttribute('tabindex', '-1');
      next?.setAttribute('tabindex', '0');
      this.svgCursorElement = next;
    }
    if (this.renderer === 'canvas' && cursorOnly) this.scheduleCanvasDraw();
    else this.applyCanvasInteractions(changed);
    this.resumeMeasuredCamera();
    if (this.focusNodeId == null) {
      this.lastAppliedFocusNodeId = null;
    } else if (
      !this.sourceMode && this.focusNodeId !== this.lastAppliedFocusNodeId &&
      this.simNodeById.has(this.focusNodeId)
    ) {
      this.lastAppliedFocusNodeId = this.focusNodeId;
      void this.focusNode(this.focusNodeId);
    }
    if (!this.visible) this.simulation?.stop();
    this.updateFocusHalo();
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
        this.focusGraphItemElement(pendingFocus);
      }
    }
    // A render that replaced the focused item's element without changing the item set (a shape,
    // renderer or edge-label wrapper change) returns focus to the same item only if it was lost.
    const repair = this.repairGraphItemFocus;
    this.repairGraphItemFocus = undefined;
    if (repair !== undefined && repair >= 0 && !activeElementIn(this.shadowRoot)) {
      if (!this.focusIsElsewhere()) this.focusGraphItemElement(repair);
    }
  }

  /** Whether the user's focus sits on something outside this graph. The document reports only the
   *  outermost shadow host, so a graph composed in another component is judged by its own root. */
  private focusIsElsewhere(): boolean {
    if (activeElementIn(this.shadowRoot) || activeElementIn(this.getRootNode() as Document | ShadowRoot) === this) return false;
    const active = activeElementIn(this.ownerDocument);
    return active !== null && active !== this.ownerDocument.body && active !== this.ownerDocument.documentElement;
  }

  /** Suppresses hover events/`data-hovered` while a node drag is in progress (tracked from the
   *  existing d3-drag `.on('start')`/`.on('end')` handlers in `applyInteractions()`) — a drag
   *  crossing over other nodes/links would otherwise spam enter/leave pairs unrelated to genuine
   *  pointer hovering. */
  private isDragging = false;
  /** Same purpose as `isDragging`, for d3-zoom pan/zoom gestures (tracked from `applyInteractions()`'s
   *  zoom `.on('start')`/`.on('end')` handlers, added by this same change). */
  private isPanning = false;

  /** Bind drag and refresh tick targets after structural renders. Let zoom write directly to the SVG. */
  private applyInteractions(changed: PropertyValues): void {
    if (!this.d3) return;
    if (this.renderer !== 'svg') return;

    const svgEl = this.renderRoot.querySelector('svg');
    const reboundSurface = svgEl && svgEl !== this.zoomedEl;
    if (svgEl && reboundSurface) {
      // Binding a fresh svg means any previous renderer="canvas" surface is gone -- stop its
      // resize watcher now (it observes the host, not the removed <canvas>, so it would keep
      // firing markCanvasDirty() for as long as the element lives in svg mode). Routed through
      // syncHostResizeObserver() rather than disconnecting outright, because fitTo="container"
      // measures through that same observer and still needs it in svg mode.
      this.syncHostResizeObserver();
      this.canvasHover = undefined;
      this.svgHoverNodeId = undefined;
      this.zoomedEl = svgEl;
      // Both queries always find a match here: the outer <g> and the focus-halo <circle> are
      // unconditional parts of the same svg template that just produced svgEl above, not
      // conditionally rendered.
      this.gEl = this.renderRoot.querySelector('g') as SVGGElement;
      this.focusHaloEl = this.renderRoot.querySelector(
        '[part="focus-halo"]'
      ) as SVGCircleElement;
      const bounds = this.effectiveZoomBounds;
      const zoomBehavior = this.d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([bounds.min, bounds.max])
        .on('start', () => {
          // A camera tween writes a transform on every frame via applyZoomTransform(), which
          // itself synchronously replays this same 'start' handler -- ignore that self-triggered
          // echo so a tween doesn't cancel itself on its own first frame.
          if (this.isApplyingZoomTransform) return;
          this.isPanning = true;
          this.cancelCameraTween();
        })
        .on('zoom', (event) => {
          this.gEl?.setAttribute('transform', event.transform.toString());
          this.updateHitAreaZoomScale(event.transform.k);
          this.updateEdgeLabelZoomGate(event.transform.k);
          this.updateNodeLabelZoomGate(event.transform.k);
          this.scheduleViewportChange();
        })
        .on('end', () => {
          this.isPanning = false;
        });
      this.zoomBehavior = zoomBehavior as unknown as typeof this.zoomBehavior;
      this.d3.select<SVGSVGElement, unknown>(svgEl).call(zoomBehavior);
      // `.call(zoomBehavior)` does not synchronously fire the 'zoom' handler above (only a real
      // user gesture or an explicit `.transform()` call does, and nothing in this component ever
      // calls `.transform()`) -- so the initial transform right here is always d3-zoom's own
      // identity transform, k=1. Apply the edge-label/node-label zoom gates against that known
      // value now, or they stay unset (labels wrongly visible) until the user's first pan/zoom,
      // regardless of what edgeLabelMinZoom/nodeLabels actually are.
      this.updateHitAreaZoomScale(1);
      this.updateEdgeLabelZoomGate(1);
      this.updateNodeLabelZoomGate(1);
    } else if (
      this.zoomBehavior &&
      (changed.has('minZoom') || changed.has('maxZoom'))
    ) {
      const bounds = this.effectiveZoomBounds;
      this.zoomBehavior.scaleExtent([bounds.min, bounds.max]);
    }

    // A renderer/mode change to `nodeLabels` alone (no structural change) still needs the zoom
    // gate re-evaluated immediately against the live camera scale -- otherwise switching from
    // 'always' to 'zoom' (or back) only takes visible effect on the next pan/zoom gesture.
    if (changed.has('nodeLabels') && this.zoomedEl) {
      this.updateNodeLabelZoomGate(this.d3.zoomTransform(this.zoomedEl).k);
    }
    if (changed.has('edgeLabelMinZoom') && this.zoomedEl) {
      this.updateEdgeLabelZoomGate(this.d3.zoomTransform(this.zoomedEl).k);
    }

    if (
      !(
        reboundSurface ||
        changed.has('simNodes') ||
        changed.has('simLinks') ||
        changed.has('nodeTypes') ||
        changed.has('withEdgeLabels') ||
        changed.has('nodeLabels') ||
        changed.has('communities')
      )
    )
      return;

    const nodeEls = Array.from(
      this.renderRoot.querySelectorAll('[part="node"]')
    ) as SVGElement[];
    this.nodeEls = nodeEls;
    this.nodeHitEls = Array.from(
      this.renderRoot.querySelectorAll('[data-hit-area="node"]')
    ) as SVGLineElement[];
    this.nodeLabelEls = nodeEls.map(
      (el) =>
        (el.parentElement?.querySelector(
          '[part="label"]'
        ) as SVGTextElement | null) ?? null
    );
    this.expandIndicatorEls = nodeEls.map(
      (el) =>
        (el.parentElement?.querySelector(
          '[part="expand-indicator"]'
        ) as SVGGElement | null) ?? null
    );
    // Dangling stubs also carry part="link" (so they inherit the same themeable styling as a
    // real edge) -- excluded here explicitly so `linkEls` stays index-aligned with `simLinks`
    // rather than relying on stubs always sorting after real links in template/DOM order.
    this.linkEls = Array.from(
      this.renderRoot.querySelectorAll('[part="link"]:not([data-dangling])')
    ) as SVGLineElement[];
    this.linkHitEls = Array.from(
      this.renderRoot.querySelectorAll('[data-hit-area="link"]')
    ) as SVGLineElement[];
    // A labeled link renders `<g>hit, line, text</g>`; an unlabeled one shares its parent with every
    // other link, so only the line's own next sibling can be its label.
    this.linkLabelEls = this.linkEls.map((el) => {
      const next = el.nextElementSibling;
      return next?.getAttribute('part') === 'link-label' ? next as SVGTextElement : null;
    });
    this.linkLabelHiddenByLength = [];
    this.danglingLinkEls = Array.from(
      this.renderRoot.querySelectorAll('[part="link"][data-dangling]')
    ) as SVGLineElement[];
    this.communityHullEls = Array.from(
      this.renderRoot.querySelectorAll('[part="hull"]')
    ) as SVGPathElement[];
    this.communityHullHitEls = Array.from(
      this.renderRoot.querySelectorAll('[data-hit-area="hull"]')
    ) as SVGPathElement[];
    this.communityLabelEls = Array.from(
      this.renderRoot.querySelectorAll('[part="community-label"]')
    ) as SVGTextElement[];

    if (this.layout !== 'layered') {
      nodeEls.forEach((el, i) => {
        const id = this.simNodes[i]?.id;
        if (id == null) return;
        for (const dragTarget of [el, this.nodeHitEls[i]]) {
          if (!dragTarget || this.boundNodeEls.has(dragTarget)) continue;
          this.boundNodeEls.add(dragTarget);
          this.d3!.select<Element, SimNode>(dragTarget).call(
            this.d3!.drag<Element, SimNode>()
              .on('start', (event) => {
                this.isDragging = true;
                // Keep a node drag from also triggering the svg's own pan gesture, and end any
                // camera tween the way that pan gesture would.
                (event.sourceEvent as Event | undefined)?.stopPropagation();
                this.cancelCameraTween();
                if (!event.active) this.simulation?.alphaTarget(0.3).restart();
                const n = this.simNodeById.get(id);
                if (n) {
                  n.fx = n.x;
                  n.fy = n.y;
                }
              })
              .on('drag', (event) => {
                const n = this.simNodeById.get(id);
                if (n) {
                  n.fx = event.x;
                  n.fy = event.y;
                }
              })
              .on('end', (event) => {
                this.isDragging = false;
                if (!event.active) this.simulation?.alphaTarget(0);
                const n = this.simNodeById.get(id);
                if (n) {
                  n.fx = null;
                  n.fy = null;
                }
              })
          );
          this.hasNodeDragBindings = true;
        }
      });
    } else if (this.hasNodeDragBindings) {
      // Layered placement is not draggable, yet a layout switch keeps the rendered node elements:
      // drop their force-layout drag listeners so presses reach the pan gesture again.
      this.hasNodeDragBindings = false;
      for (const target of [...nodeEls, ...this.nodeHitEls]) {
        const selection = this.d3.select<Element, SimNode>(target) as unknown as {
          on?(type: string, listener: null): unknown;
        };
        selection.on?.('.drag', null);
      }
    }
  }

  /** Whether any rendered node may still carry a d3-drag binding from a force layout. */
  private hasNodeDragBindings = false;

  /**
   * Keeps SVG pointer strokes at their tokenized screen-space size. WebKit computes
   * `vector-effect: non-scaling-stroke` correctly but still hit-tests the pre-vector-effect,
   * transformed width, so explicit inverse zoom is required for the interactive geometry.
   */
  private updateHitAreaZoomScale(zoom: number): void {
    const safeZoom = finiteRange(zoom, 1, Number.EPSILON);
    this.gEl?.style.setProperty(
      '--_lr-graph-hit-area-scale',
      String(1 / safeZoom)
    );
  }

  /** The `renderer="canvas"` twin of `applyInteractions()`'s svg zoom-bind branch -- binds d3-zoom
   *  and the pointer/hit-testing handlers to the just-rendered `<canvas>` once (guarded by the same
   *  `zoomedEl` field `applyInteractions()` uses, so `focusNode()`/`fit()`/`tweenCamera()` keep
   *  working unmodified against whichever element -- svg or canvas -- is currently bound), then
   *  marks the canvas dirty on every call so any structural/style-affecting change (new nodes/
   *  links, a selection change, a hiddenTypes toggle, ...) schedules a fresh draw the same way a
   *  Lit re-render already does for svg mode. */
  private applyCanvasInteractions(changed: PropertyValues): void {
    if (this.renderer !== 'canvas' || !this.canvasEl) return;
    if (this.canvasEl !== this.zoomedEl) {
      this.zoomedEl = this.canvasEl;
      // Any SVG surface this replaces took its hovered node with it.
      this.svgHoverNodeId = undefined;
      this.setUpCanvasSurface();
    }
    const bounds = this.effectiveZoomBounds;
    this.zoomBehavior?.scaleExtent([bounds.min, bounds.max]);
    if (!this.paintUpdate && this.canvasScene) {
      for (const [property, map, flag] of [
        ['selectedNodeIds', this.canvasNodesById, 'selected'],
        ['selectedEdgeIds', this.canvasLinksById, 'selected'],
        ['dimmedNodeIds', this.canvasNodesById, 'dimmed'],
        ['dimmedEdgeIds', this.canvasLinksById, 'dimmed'],
      ] as const) {
        if (!changed.has(property)) continue;
        const before = identitySet((changed.get(property) as readonly string[] | undefined) ?? []);
        const after = identitySet(this[property]);
        for (const id of before) { const item = map.get(id); if (item) item[flag] = after.has(id); }
        for (const id of after) { const item = map.get(id); if (item) item[flag] = true; }
      }
      if (changed.has('focusNodeId')) {
        const node = this.focusNodeId == null ? undefined : this.simNodeById.get(this.focusNodeId);
        this.canvasScene.focusHalo = node ? { x: node.x ?? 0, y: node.y ?? 0, r: this.nodeRadius(node) + FOCUS_HALO_PADDING } : undefined;
      }
      this.scheduleCanvasDraw();
    } else this.markCanvasDirty();
  }

  /**
   * Runs on every d3-force simulation tick (up to ~300 while a graph settles
   * on load, continuously while a node is being dragged via
   * `alphaTarget(0.3)`). Writes positions straight to the already-rendered
   * DOM via `setAttribute()` instead of reassigning the reactive
   * `simNodes`/`simLinks` properties, which would force a full Lit re-render
   * (and, before the structural-render gate in `applyInteractions()`, an
   * unconditional `querySelectorAll` scan) on every single frame. Writing attributes
   * directly (rather than wrapping each element in a d3 selection just to
   * call `.attr()`) avoids allocating a throwaway Selection per element on
   * this component's highest-frequency code path.
   */
  private onTick(): void {
    this.syncDanglingStubTargets();
    // Keep the remembered-position cache current with a position captured mid-settle or mid-drag
    // (not just the one snapshotted at the end of rebuildSimulation()) -- a hiddenTypes toggle
    // that lands before the next structural rebuild should still restore a node to where it
    // actually was, not an earlier, since-superseded snapshot. Plain Map writes, no DOM/no
    // reactive-property touch, so this stays on the same cheap per-tick path as the rest of this
    // method.
    for (const n of this.simNodes) {
      if (n.x != null && n.y != null) {
        const position = this.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        position.x = n.x;
        position.y = n.y;
        this.lastPositionById.set(n.id, position);
      }
    }
    if (this.renderer === 'canvas') {
      if (this.canvasScene) this.refreshCanvasGeometry(this.canvasScene);
      this.markCanvasCameraDirty();
      this.scheduleViewportChange();
      return;
    }
    this.simNodes.forEach((n, i) => {
      const el = this.nodeEls[i];
      if (el) {
        if (el.tagName === 'circle') {
          el.setAttribute('cx', String(n.x ?? 0));
          el.setAttribute('cy', String(n.y ?? 0));
        } else {
          el.setAttribute('transform', `translate(${n.x ?? 0},${n.y ?? 0})`);
        }
      }
      const hit = this.nodeHitEls[i];
      if (hit) {
        hit.setAttribute('x1', String((n.x ?? 0) - NODE_HIT_SEGMENT_HALF));
        hit.setAttribute('y1', String(n.y ?? 0));
        hit.setAttribute('x2', String((n.x ?? 0) + NODE_HIT_SEGMENT_HALF));
        hit.setAttribute('y2', String(n.y ?? 0));
      }
      const label = this.nodeLabelEls[i];
      if (label) {
        label.setAttribute('x', String((n.x ?? 0) + this.nodeRadius(n) + 2));
        label.setAttribute('y', String(n.y ?? 0));
      }
    });
    this.simLinks.forEach((l, i) => {
      const line = this.linkEls[i];
      const coordinates = this.linkCoordinates(l);
      for (const target of [line, this.linkHitEls[i]]) {
        if (!target) continue;
        target.setAttribute('x1', String(coordinates.x1));
        target.setAttribute('y1', String(coordinates.y1));
        target.setAttribute('x2', String(coordinates.x2));
        target.setAttribute('y2', String(coordinates.y2));
      }
    });
    if (this.withEdgeLabels) {
      this.simLinks.forEach((l, i) => {
        const labelEl = this.linkLabelEls[i];
        if (!labelEl) return;
        const label = ownGraphText(l, 'label');
        const pos = this.edgeLabelPosition(l);
        labelEl.setAttribute('x', String(pos.x));
        labelEl.setAttribute('y', String(pos.y));
        const { x1, y1, x2, y2 } = this.linkCoordinates(l);
        const edgeLength = Math.hypot(x2 - x1, y2 - y1);
        const tooLong =
          this.edgeLabelWidth(label ?? '') >
          edgeLength * EDGE_LABEL_LENGTH_GATE_RATIO;
        if (this.linkLabelHiddenByLength[i] !== tooLong) {
          this.linkLabelHiddenByLength[i] = tooLong;
          labelEl.setAttribute('visibility', tooLong ? 'hidden' : 'visible');
        }
      });
    }
    this.simNodes.forEach((n, i) => {
      const indicator = this.expandIndicatorEls[i];
      if (indicator)
        indicator.setAttribute(
          'transform',
          `translate(${n.x ?? 0},${n.y ?? 0})`
        );
    });
    // Dangling stubs are excluded from d3-force's own simulation input (see
    // rebuildSimulation()'s "stubs never enter d3-force's own simulation input"), so the
    // synthetic target position the danglingLinks loop at the top of this method just
    // recomputed is never picked up by the simLinks loop above -- write it here the same way,
    // or a stub stays frozen at its pre-settle position while the source node it hangs off
    // keeps moving.
    this.danglingLinks.forEach((l, i) => {
      const line = this.danglingLinkEls[i];
      if (!line) return;
      const coordinates = this.linkCoordinates(l);
      line.setAttribute('x1', String(coordinates.x1));
      line.setAttribute('y1', String(coordinates.y1));
      line.setAttribute('x2', String(coordinates.x2));
      line.setAttribute('y2', String(coordinates.y2));
    });
    this.updateFocusHalo();
    this.visibleCommunities().forEach((entry, i) => {
      const hullEl = this.communityHullEls[i];
      const hullHitEl = this.communityHullHitEls[i];
      const labelEl = this.communityLabelEls[i];
      if (!hullEl && !hullHitEl && !labelEl) return;
      const hull = this.communityHull(entry.members);
      if (hullEl) hullEl.setAttribute('d', hullPathD(hull));
      if (hullHitEl) hullHitEl.setAttribute('d', hullPathD(hull));
      if (labelEl) {
        labelEl.setAttribute('x', String(hullCentroidX(hull)));
        labelEl.setAttribute('y', String(hullTopY(hull) - HULL_PADDING));
      }
    });
    // A settling/dragged simulation moves rendered node screen positions the same way a pan/zoom
    // does, even with the camera transform unchanged -- see `lr-viewport-change`'s class doc.
    this.scheduleViewportChange();
  }

  /** Places each dangling stub's synthetic target a fixed offset from its source. Every layout path
   *  calls it once positions are known: the animated tick, the synchronous seeded/reduced-motion
   *  settle (whose manual ticks dispatch no tick event) and the layered layout (which never ticks). */
  private syncDanglingStubTargets(): void {
    for (const l of this.danglingLinks) {
      const source = l.source as SimNode;
      const target = l.target as SimNode;
      target.x = (source.x ?? 0) + STUB_OFFSET_PX;
      target.y = (source.y ?? 0) + STUB_OFFSET_PX;
    }
  }

  private rebuildSimulation(): void {
    if (this.view !== '2d' || !this.d3) return;
    this.simulation?.stop();
    this.boundNodeEls = new WeakSet();

    // Prune remembered positions for ids no longer present in `this.nodes` at all (not merely
    // hidden by hiddenTypes) -- otherwise this cache would grow forever across a long-lived,
    // mutating graph instead of tracking only ids that could plausibly reappear.
    const liveIds = new Set(this.graphModel.nodes.map((n) => n.id));
    for (const id of this.lastPositionById.keys()) {
      if (!liveIds.has(id)) this.lastPositionById.delete(id);
    }

    // Carry over each existing SimNode's settled position/velocity (and any
    // in-progress drag fx/fy) by id instead of starting every node fresh —
    // otherwise any structural nodes/links change (e.g. appending one new
    // node to a live/streaming graph) would discard every already-settled
    // node's (x, y) and restart the whole force layout's ~300-tick random-
    // start settle animation from scratch. Only nodes with no previous
    // counterpart (genuinely new ids) get forceSimulation()'s default
    // fresh random start below.
    const visible = this.visibleNodes();

    if (this.layout === 'layered') {
      if (!this.layeredEngine) { void this.ensureLayered(); return; }
      this.rebuildLayeredLayout(visible);
      return;
    }

    const prevById = new Map(this.simNodes.map((n) => [n.id, n]));
    const nodes: SimNode[] = visible.map((n) => {
      const prev = prevById.get(n.id);
      if (prev) return { ...prev, ...n };
      // A node hidden by hiddenTypes and now visible again has no prevById entry (it fell out of
      // simNodes while hidden) but may still have a remembered settled position from before it was
      // hidden -- restore that instead of leaving it for the neighbor-jitter/seed spawn logic below,
      // or forceSimulation()'s own random start, to place it as if it were a brand-new node.
      const remembered = this.lastPositionById.get(n.id);
      return remembered ? { ...n, x: remembered.x, y: remembered.y } : { ...n };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved: resolvedLinks, dangling: danglingLinks } =
      this.resolveLinksAgainst(byId);
    const links = resolvedLinks; // stubs never enter d3-force's own simulation input
    this.danglingLinks = danglingLinks;

    const seedForSpawn = this.safeSeed;

    // Give a brand-new node with no carried-over position (from prevById above) a spawn point
    // near an already-positioned neighbor instead of forceSimulation()'s eventual random start --
    // expanded neighborhoods bloom around their origin instead of flying in from nowhere. Only
    // touches nodes with no position yet, so it can't move anything already settled.
    // Links per node in link order; with no positioned node there is nothing to anchor to.
    const incidentLinks = new Map<string, SimLink[]>();
    if (nodes.some((n) => n.x != null))
      for (const l of resolvedLinks)
        for (const id of new Set([(l.source as SimNode).id, (l.target as SimNode).id])) {
          const incident = incidentLinks.get(id);
          if (incident) incident.push(l);
          else incidentLinks.set(id, [l]);
        }
    for (const n of nodes) {
      if (n.x != null && n.y != null) continue;
      const neighborLink = incidentLinks.get(n.id)?.find((l) => {
        const source = l.source as SimNode;
        const target = l.target as SimNode;
        return (
          (source.id === n.id && target.x != null) ||
          (target.id === n.id && source.x != null)
        );
      });
      if (!neighborLink) continue;
      const source = neighborLink.source as SimNode;
      const target = neighborLink.target as SimNode;
      const neighbor = source.id === n.id ? target : source;
      const jitterRadius = this.safeLinkDistance / 2;
      const angle =
        seedForSpawn != null
          ? (hashNodeSeed(seedForSpawn, n.id) / 4294967296) * Math.PI * 2
          : Math.random() * Math.PI * 2;
      // The neighbor was chosen above for having a non-null x.
      n.x = neighbor.x! + Math.cos(angle) * jitterRadius;
      n.y = (neighbor.y ?? 0) + Math.sin(angle) * jitterRadius;
    }

    // Give any remaining brand-new nodes (no carried-over position from prevById above, and no
    // already-positioned neighbor for the jitter spawn above to anchor to) a deterministic
    // starting x/y, keyed by node id, instead of leaving them for forceSimulation() below to
    // randomize. Nodes that already have a position are left untouched — same "only randomize
    // nodes without x/y" rule forceSimulation() itself follows — so an incremental update to a
    // seeded, already-settled graph doesn't reshuffle existing nodes.
    if (seedForSpawn != null) {
      for (const n of nodes) {
        if (n.x != null && n.y != null) continue;
        const rng = mulberry32(hashNodeSeed(seedForSpawn, n.id));
        n.x = rng() * this.safeWidth;
        n.y = rng() * this.safeHeight;
      }
    }

    this.linkForce = this.d3
      .forceLink<SimNode, SimLink>(links)
      .distance(this.safeLinkDistance);
    this.chargeForce = this.d3
      .forceManyBody<SimNode>()
      .strength(this.safeChargeStrength);

    const simulation = this.d3
      .forceSimulation<SimNode, SimLink>(nodes)
      .force('link', this.linkForce)
      .force('charge', this.chargeForce)
      .force(
        'center',
        this.d3.forceCenter(this.safeWidth / 2, this.safeHeight / 2)
      )
      .force(
        'collide',
        this.d3
          .forceCollide<SimNode>()
          .radius((n: SimNode) => this.nodeRadius(n) + 10)
      )
      .on('tick', () => this.onTick());
    this.simulation = simulation;
    if (!this.visible) simulation.stop();

    if (prefersReducedMotion(this) || this.safeSeed != null) {
      // Pin every node that already had a known position before this rebuild -- either carried
      // over directly (fx/fy, the same mechanism a user drag uses) or restored from
      // lastPositionById after being hidden by hiddenTypes -- so introducing a new node/link can't
      // visibly reposition it during this synchronous settle. Only a genuinely new node (no prior
      // counterpart in either source) is free to move while the simulation converges. A node whose
      // fx/fy was already set (an active user drag concurrent with this rebuild) is left alone
      // entirely -- both the pin and the later release below only apply to a node this loop itself
      // pinned, so a real in-progress drag's own fx/fy is never clobbered. Everything this loop
      // does pin gets released again immediately below, so this has no lasting effect on a later
      // user-initiated drag, nor on the live, async settle a non-seeded/non-reduced-motion graph
      // still animates over ~300 frames.
      const pinnedForSettle = new Set<string>();
      for (const n of nodes) {
        const hadKnownPosition =
          prevById.has(n.id) || this.lastPositionById.has(n.id);
        if (
          hadKnownPosition &&
          n.x != null &&
          n.y != null &&
          n.fx == null &&
          n.fy == null
        ) {
          n.fx = n.x;
          n.fy = n.y;
          pinnedForSettle.add(n.id);
        }
      }
      // Converge synchronously instead of animating the settle over ~300
      // rendered frames — the simulation is already stopped (alpha at
      // alphaMin) by the time the DOM for this rebuild is first painted.
      // A seed converging synchronously (not just deterministically-seeded)
      // is what makes its end state reproducible: two runs must agree on the
      // exact same number of ticks, not merely start from the same x/y.
      // User-initiated motion (dragging a node) is unaffected.
      simulation.stop();
      while (simulation.alpha() > simulation.alphaMin()) simulation.tick();
      for (const n of nodes) {
        if (pinnedForSettle.has(n.id)) {
          n.fx = null;
          n.fy = null;
        }
      }
    }

    // Assign these SAME array/object references (not copies) exactly once
    // for this structural rebuild: forceSimulation(nodes) above already
    // initialized their .x/.y synchronously, so this one Lit re-render
    // creates the initial DOM with correct starting positions. Every
    // subsequent tick mutates these same node/link objects in place and
    // calls onTick() to write positions straight to the DOM — reassigning
    // simNodes/simLinks on every tick (as before) would force a full Lit
    // re-render up to ~300 times on load and continuously while dragging.
    this.syncDanglingStubTargets();
    this.simNodes = nodes;
    this.simNodeById = byId;
    this.simLinks = links;

    for (const n of nodes) {
      if (n.x != null && n.y != null)
        this.lastPositionById.set(n.id, { x: n.x, y: n.y });
    }

    this.announceHiddenNodeCount(nodes.length);
  }

  /** Announces the current hidden-node count via the live region -- shared by both the force and
   *  layered rebuild paths (each calls this with its own final visible-node count) so `hiddenTypes`
   *  filtering announces identically regardless of `layout`. Called from right here (not from
   *  willUpdate()/updated() gated on a 'hiddenTypes'/'nodes' PropertyValues diff) because
   *  rebuildSimulation() itself is also invoked directly from connectedCallback() once the lazy d3
   *  peer deps resolve -- a call that never goes through Lit's changed-property diffing at all.
   *  Computing it there instead would miss that path entirely: a graph mounted with hiddenTypes
   *  already set would compute this from a still-empty simNodes (0 settled nodes yet) on the
   *  property-driven pass, then never get a chance to correct it once the real simNodes became
   *  available. Only ever touches graphLiveText when there's something to say -- a node is
   *  currently hidden, or one just stopped being hidden -- so a consumer that never sets
   *  hiddenTypes gets no extra live-region output. */
  private announceHiddenNodeCount(visibleNodeCount: number): void {
    const totalNodeCount = this.graphModel.nodes.length;
    const hiddenNodeCount = totalNodeCount - visibleNodeCount;
    if (
      totalNodeCount > 0 &&
      (hiddenNodeCount > 0 || this.lastHiddenNodeCount > 0)
    ) {
      this.graphLiveText = this.localize('graphNodesHidden', undefined, {
        hidden: getNumberFormat(this.effectiveLocale).format(hiddenNodeCount),
        total: getNumberFormat(this.effectiveLocale).format(totalNodeCount),
      });
    }
    this.lastHiddenNodeCount = hiddenNodeCount;
  }

  /** The `layout="layered"` path: computes final positions synchronously via the shared
   *  `layeredLayout()` util (2r x 2r boxes, `gapY = edgeDistance`, `gapX = 12`), centers the
   *  drawing in `width` x `height`, and skips forceSimulation() entirely -- no `this.simulation`,
   *  no ticking, no `prevById` carry-over (deterministic input -> output makes it unnecessary; a
   *  structural change simply recomputes wholesale). `lr-graph` never passes `fixedPositions`. */
  private rebuildLayeredLayout(visible: readonly LyraGraphNode[]): void {
    const boxes = visible.map((n) => {
      const r = this.nodeRadius(n);
      return { id: n.id, width: r * 2, height: r * 2 };
    });
    const visibleIds = new Set(visible.map((n) => n.id));
    const edges = this.graphModel.links
      .filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target))
      .map((l) => ({ source: l.source, target: l.target }));
    const { positions: raw } = this.layeredEngine!({
      nodes: boxes,
      edges,
      options: { gapX: 12, gapY: this.safeLinkDistance },
    });

    const bounds = extent(raw.values(), (point) => point.x, (point) => point.y);
    const offsetX = raw.size
      ? this.safeWidth / 2 - (bounds!.minX + (bounds!.maxX - bounds!.minX) / 2)
      : this.safeWidth / 2;
    const offsetY = raw.size
      ? this.safeHeight / 2 - (bounds!.minY + (bounds!.maxY - bounds!.minY) / 2)
      : this.safeHeight / 2;

    const nodes: SimNode[] = visible.map((n) => {
      // layeredLayout() (above) assigns a position for every node id in its `nodes` input, and
      // `boxes` (built from this same `visible` array) is exactly that input, so raw.get(n.id)
      // always finds a match here.
      const p = raw.get(n.id)!;
      return { ...n, x: p.x + offsetX, y: p.y + offsetY };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved, dangling } = this.resolveLinksAgainst(byId);
    this.danglingLinks = dangling;
    this.syncDanglingStubTargets();
    this.simulation = undefined;
    this.simNodes = nodes;
    this.simNodeById = byId;
    this.simLinks = resolved;
    for (const n of nodes) {
      if (n.x != null && n.y != null)
        this.lastPositionById.set(n.id, { x: n.x, y: n.y });
    }
    this.announceHiddenNodeCount(nodes.length);
  }

  private selectionActionAuthority(): () => boolean {
    const current = this.sourceAuthority();
    const selectedNodes = this.selectedNodeIds, selectedEdges = this.selectedEdgeIds;
    const nodes = this.nodes, edges = this.edges, columns = this.graphColumns;
    const view = this.view, renderer = this.renderer, mode = this.selectionMode;
    const hiddenTypes = this.hiddenTypes;
    // Activation listeners own any replacement selection, data, or presentation immediately,
    // before Lit updates the rendered controls. The connection epoch also retires an action
    // when a listener removes and reconnects the same graph in one turn.
    return () => current() && selectedNodes === this.selectedNodeIds && selectedEdges === this.selectedEdgeIds &&
      view === this.view && renderer === this.renderer && mode === this.selectionMode && hiddenTypes === this.hiddenTypes &&
      (this.sourceMode || (columns === this.graphColumns && !this.engineColumnsInvalid &&
        (columns !== undefined || (nodes === this.nodes && edges === this.edges))));
  }

  private onNodeClick(node: SimNode, e?: MouseEvent | KeyboardEvent): void {
    if (this.sourceDiagramBlocked) return;
    const current = this.selectionActionAuthority();
    const detail = { nodeId: node.id, x: node.x ?? 0, y: node.y ?? 0 };
    this.emit('lr-node-activate', { ...detail });
    if (current()) this.emitSelectionIntent('node', node.id, !!(e?.ctrlKey || e?.metaKey));
  }

  /** Returns a node's current position in the graph's local drawing space. */
  getNodePosition(id: string): { x: number; y: number } | undefined {
    if (this.graphColumnsBlocked) return undefined;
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
    if (!this.sourceMode && this.graphColumns !== undefined && this.engineColumnsInvalid) return undefined;
    if (this.view === '2d') return undefined;
    if (this.spatial) return this.spatial.position(id);
    if (!this.sourceMode && this.engineColumns) { const row = this.engineColumns.row(id), positions = this.engineColumns.data.positions; return row === undefined ? undefined : positions ? Object.freeze({ x: positions[row * 3]!, y: positions[row * 3 + 1]!, z: positions[row * 3 + 2]! }) : spatialNodePosition({ id }); }
    const node = this.visibleNodes().find(candidate => candidate.id === id);
    return node ? spatialNodePosition(node) : undefined;
  }

  /** Projected CSS pixels relative to this element's border-box top-left. Undefined for list
   * view, missing/hidden nodes, a spatial point behind the near plane or a 3D surface without a
   * visible box. Add the host's viewport
   * rect left/top to anchor a viewport-positioned overlay. This method does not move the camera. */
  getNodeScreenPosition(id: string): { x: number; y: number } | undefined {
    if (this.graphColumnsBlocked) return undefined;
    if (this.view !== '2d') return this.spatial?.screenPosition(id);
    const position = this.getNodePosition(id);
    if (!position || !this.zoomedEl || !this.d3) return undefined;
    const hostRect = this.getBoundingClientRect();
    const rect = this.zoomedEl.getBoundingClientRect();
    const camera = this.d3.zoomTransform(this.zoomedEl);
    const x = position.x * camera.k + camera.x, y = position.y * camera.k + camera.y;
    if ('getScreenCTM' in this.zoomedEl) {
      const matrix = this.zoomedEl.getScreenCTM();
      if (!matrix) return undefined;
      return { x: matrix.a * x + matrix.c * y + matrix.e - hostRect.left, y: matrix.b * x + matrix.d * y + matrix.f - hostRect.top };
    }
    // The canvas camera works in layout pixels; the result, like the SVG branch, is visual pixels.
    const scale = layoutScale(this.zoomedEl);
    return { x: rect.left - hostRect.left + x * scale.x, y: rect.top - hostRect.top + y * scale.y };
  }

  private onLinkClick(link: SimLink, e?: MouseEvent | KeyboardEvent): void {
    if (this.sourceDiagramBlocked) return;
    const source =
      typeof link.source === 'object'
        ? (link.source as SimNode).id
        : String(link.source);
    const target =
      typeof link.target === 'object'
        ? (link.target as SimNode).id
        : String(link.target);
    const current = this.selectionActionAuthority();
    this.emit('lr-edge-activate', {
      sourceNodeId: source,
      targetNodeId: target,
      ...(link.id ? { edgeId: link.id } : {}),
    });
    if (current()) this.emitSelectionIntent(
      'link',
      this.linkKey(link),
      !!(e?.ctrlKey || e?.metaKey)
    );
  }

  private onNodeEnter(node: SimNode, e: MouseEvent): void {
    if (this.isDragging || this.isPanning || this.isCameraTweening) return;
    (e.currentTarget as SVGElement).setAttribute('data-hovered', '');
    this.svgHoverNodeId = node.id;
    this.emit('lr-node-enter', { nodeId: node.id });
  }

  private onNodeLeave(node: SimNode, e: MouseEvent): void {
    if (this.svgHoverNodeId !== node.id) return;
    (e.currentTarget as SVGElement).removeAttribute('data-hovered');
    this.svgHoverNodeId = undefined;
    this.emit('lr-node-leave', { nodeId: node.id });
  }

  /** Forgets SVG hover silently when its surface leaves the document or the 2D view: no pointer
   *  leave arrives for a detached element, so the next entry starts a fresh hover. */
  private retireSvgHover(): void {
    this.svgHoverNodeId = undefined;
    for (const element of this.renderRoot.querySelectorAll('[data-hovered]')) element.removeAttribute('data-hovered');
  }

  private onNodeDblClick(node: SimNode, e: MouseEvent): void {
    // Stops the dblclick from also reaching the svg's own d3-zoom double-click-to-zoom-in
    // listener -- background double-click (not on a node) keeps that default behavior.
    e.stopPropagation();
    this.emit('lr-node-expand', { nodeId: node.id });
  }

  private onLinkEnter(link: SimLink, e: MouseEvent): void {
    if (this.isDragging || this.isPanning || this.isCameraTweening) return;
    (e.currentTarget as SVGElement).setAttribute('data-hovered', '');
    this.emitEdgeHover('enter', this.linkHoverDetail(link));
  }

  private linkHoverDetail(
    link: SimLink
  ): LyraGraphEventMap['lr-edge-enter']['detail'] {
    const source =
      typeof link.source === 'object'
        ? (link.source as SimNode).id
        : String(link.source);
    const target =
      typeof link.target === 'object'
        ? (link.target as SimNode).id
        : String(link.target);
    return {
      sourceNodeId: source,
      targetNodeId: target,
      ...(link.id ? { edgeId: link.id } : {}),
    };
  }

  private onLinkLeave(link: SimLink, e: MouseEvent): void {
    const element = e.currentTarget as SVGElement;
    if (!element.hasAttribute('data-hovered')) return;
    element.removeAttribute('data-hovered');
    this.emitEdgeHover('leave', this.linkHoverDetail(link));
  }

  /** Emits one canonical hover event with an independent detail object. */
  private emitEdgeHover(
    phase: 'enter' | 'leave',
    detail: LyraGraphEventMap['lr-edge-enter']['detail']
  ): void {
    this.emit(phase === 'enter' ? 'lr-edge-enter' : 'lr-edge-leave', { ...detail });
  }

  private nodeAccessibleText(node: LyraGraphNode): string {
    let text =
      ownGraphText(node, 'accessibleLabel') ||
      ownGraphText(node, 'label') ||
      node.id;
    const type = this.resolveNodeType(node);
    const typeLabel = type ? ownGraphText(type, 'label') : undefined;
    if (typeLabel !== undefined)
      text = this.localize('graphTypedNode', undefined, {
        label: text,
        type: typeLabel,
      });
    if (node.expandable)
      text = this.localize('graphExpandableItem', undefined, { item: text });
    return text;
  }

  /** One bounded tooltip/content-summary model shared by SVG, canvas and live announcements. */
  private boundedGraphText(value: unknown): string {
    if (typeof value !== 'string') return '';
    const normalized = value.replace(/\s+/g, ' ').trim();
    return normalized.length > 512
      ? `${normalized.slice(0, 512)}…`
      : normalized;
  }

  private nodeTooltipText(node: LyraGraphNode): string {
    return this.boundedGraphText(
      ownGraphText(node, 'description') ||
        ownGraphText(node, 'label') ||
        ownGraphText(node, 'accessibleLabel') ||
        node.id
    );
  }

  private linkAccessibleText(link: SimLink): string {
    const accessibleLabel = ownGraphText(link, 'accessibleLabel');
    if (accessibleLabel) return accessibleLabel;
    // Rendered links always carry projected endpoints: a resolved node, or the string/number id
    // of an endpoint that the simulation has not resolved yet.
    const endpointText = (endpoint: SimLink['source']): string =>
      typeof endpoint === 'object'
        ? this.nodeAccessibleText(endpoint)
        : String(endpoint);
    const source = endpointText(link.source);
    const target = endpointText(link.target);
    return (
      ownGraphText(link, 'label') ||
      this.localize('graphLink', undefined, { source, target })
    );
  }

  private linkTooltipText(link: SimLink): string {
    return this.boundedGraphText(
      ownGraphText(link, 'description') ||
        ownGraphText(link, 'label') ||
        ownGraphText(link, 'accessibleLabel') ||
        this.linkAccessibleText(link)
    );
  }

  private linkCoordinates(link: SimLink): {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } {
    const source = link.source as SimNode;
    const target = link.target as SimNode;
    const x1 = source.x ?? 0;
    const y1 = source.y ?? 0;
    const targetX = target.x ?? 0;
    const targetY = target.y ?? 0;
    if (!link.directed || link.dangling)
      return { x1, y1, x2: targetX, y2: targetY };
    const dx = targetX - x1;
    const dy = targetY - y1;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return { x1, y1, x2: targetX, y2: targetY };
    const inset = Math.min(this.nodeRadius(target), distance);
    return {
      x1,
      y1,
      x2: targetX - (dx / distance) * inset,
      y2: targetY - (dy / distance) * inset,
    };
  }

  /** World-space midpoint of a link, offset EDGE_LABEL_OFFSET_PX perpendicular to the segment
   *  (horizontal, unrotated text — rotated edge-label text is a readability and RTL hazard). */
  private edgeLabelPosition(link: SimLink): { x: number; y: number } {
    const { x1, y1, x2, y2 } = this.linkCoordinates(link);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (len === 0) return { x: mx, y: my };
    return {
      x: mx + (-dy / len) * EDGE_LABEL_OFFSET_PX,
      y: my + (dx / len) * EDGE_LABEL_OFFSET_PX,
    };
  }

  /** The edge-label font size in used pixels: `--lr-font-size-2xs` resolved against the live root
   *  (rem) or own (em) font size through the shared `resolveCssTokenLength()`, so canvas text matches
   *  what the same token paints in CSS on a page that isn't at the default 16px root size. A token
   *  without a usable pixel length falls back to DEFAULT_EDGE_LABEL_FONT_PX rather than being
   *  measured as raw pixels. CSS math resolves in the host's theme scope. */
  private edgeLabelFontPx(): number {
    const raw = this.computedStyle()
      .getPropertyValue('--lr-font-size-2xs')
      .trim();
    return resolveCssTokenLength(raw, { host: this }) ?? DEFAULT_EDGE_LABEL_FONT_PX;
  }

  private edgeLabelContext(): CanvasRenderingContext2D | null {
    if (this.edgeLabelMeasureCanvas?.ownerDocument !== this.ownerDocument) {
      this.edgeLabelMeasureCanvas = this.ownerDocument.createElement('canvas');
      this.edgeLabelMeasureCtx = this.edgeLabelMeasureCanvas.getContext('2d');
    }
    return this.edgeLabelMeasureCtx ?? null;
  }

  private edgeLabelWidth(text: string): number {
    const cached = this.edgeLabelWidthCache.get(text);
    if (cached != null) return cached;
    const ctx = this.edgeLabelContext();
    let width: number;
    if (ctx) {
      const fontFamily =
        this.computedStyle().getPropertyValue('--lr-font').trim() ||
        'sans-serif';
      ctx.font = `${this.edgeLabelFontPx()}px ${fontFamily}`;
      width = ctx.measureText(text).width;
    } else {
      width = text.length * this.edgeLabelFontPx() * 0.6;
    }
    // Bound the cache under label churn (a streaming graph can cycle through unbounded distinct
    // label texts) -- Map iteration yields insertion order, so evicting the first key drops the
    // oldest-measured entry.
    if (this.edgeLabelWidthCache.size >= EDGE_LABEL_WIDTH_CACHE_MAX) {
      const oldest = this.edgeLabelWidthCache.keys().next().value;
      if (oldest !== undefined) this.edgeLabelWidthCache.delete(oldest);
    }
    this.edgeLabelWidthCache.set(text, width);
    return width;
  }

  /** Toggles `data-edge-labels-hidden` on the cached zoomed `<g>` when crossing `edgeLabelMinZoom`
   *  -- called from the d3-zoom `'zoom'` handler (render-free, CSS hides `[part="link-label"]`
   *  beneath the attribute) so this scales with every pan/zoom event without a Lit re-render. */
  private updateEdgeLabelZoomGate(k: number): void {
    if (!this.gEl) return;
    if (k < this.safeEdgeLabelMinZoom)
      this.gEl.setAttribute('data-edge-labels-hidden', '');
    else this.gEl.removeAttribute('data-edge-labels-hidden');
  }

  /** The `renderer="svg"` sibling of `updateEdgeLabelZoomGate()`: toggles
   *  `data-node-labels-hidden` on the cached zoomed `<g>` when `resolvedNodeLabelsMode === 'zoom'`
   *  crosses `NODE_LABEL_MIN_ZOOM`, and always clears it otherwise (`'always'` never hides,
   *  `'none'` never renders `[part="label"]` in the first place, so the attribute is moot either
   *  way) -- render-free, CSS hides `[part="label"]` beneath the attribute, so this scales with
   *  every pan/zoom event without a Lit re-render. */
  private updateNodeLabelZoomGate(k: number): void {
    if (!this.gEl) return;
    if (this.resolvedNodeLabelsMode === 'zoom' && k < NODE_LABEL_MIN_ZOOM)
      this.gEl.setAttribute('data-node-labels-hidden', '');
    else this.gEl.removeAttribute('data-node-labels-hidden');
  }

  /** The roving-tabindex/keyboard-cursor index space concatenates three item kinds in one order:
   *  nodes, then links, then community hulls. These two helpers are the single definition of where
   *  each later segment starts. Every consumer -- the total count, the identity/text
   *  decompositions, the reverse lookup, and both render branches' offscreen cursor items --
   *  derives from them, so adding a fourth kind or reordering the three is one edit instead of six
   *  that can silently fall out of step and point keyboard focus at the wrong item. */
  private linkIndexBase(): number {
    return this.simNodes.length;
  }

  private communityIndexBase(): number {
    return this.linkIndexBase() + this.navigableLinks().length;
  }

  private graphItemCount(): number {
    return this.communityIndexBase() + this.visibleCommunities().length;
  }

  private normalizedGraphItem(index = this.activeGraphItem): number {
    const count = this.graphItemCount();
    return clampIndex(index, count);
  }

  private graphItemIdentity(index: number): GraphItemIdentity | undefined {
    if (index < 0) return undefined;
    if (index < this.linkIndexBase()) {
      const node = this.simNodes[index];
      return node ? { kind: 'node', id: node.id } : undefined;
    }
    if (index < this.communityIndexBase()) {
      const link = this.navigableLinks()[index - this.linkIndexBase()];
      return link ? { kind: 'link', id: this.linkKey(link) } : undefined;
    }
    const community =
      this.visibleCommunities()[index - this.communityIndexBase()]?.community;
    return community ? { kind: 'community', id: community.id } : undefined;
  }

  private graphItemIndex(identity: GraphItemIdentity): number {
    if (identity.kind === 'node')
      return this.simNodes.findIndex((node) => node.id === identity.id);
    if (identity.kind === 'link') {
      const index = this.navigableLinks().findIndex(
        (link) => this.linkKey(link) === identity.id
      );
      return index < 0 ? -1 : this.linkIndexBase() + index;
    }
    const index = this.visibleCommunities().findIndex(
      (entry) => entry.community.id === identity.id
    );
    return index < 0 ? -1 : this.communityIndexBase() + index;
  }

  private communityText(community: LyraGraphCommunity): string {
    return ownGraphText(community, 'label') ?? community.id;
  }

  private graphItemText(index: number): string {
    if (index < this.linkIndexBase()) {
      const node = this.simNodes[index];
      return node
        ? this.localize('graphNode', undefined, {
            label: this.nodeTooltipText(node),
          })
        : '';
    }
    if (index < this.communityIndexBase()) {
      const link = this.navigableLinks()[index - this.linkIndexBase()];
      return link ? this.linkTooltipText(link) : '';
    }
    const entry = this.visibleCommunities()[index - this.communityIndexBase()];
    return entry
      ? this.localize('graphCommunity', undefined, {
          label: this.communityText(entry.community),
          count: getNumberFormat(this.effectiveLocale).format(
            entry.members.length
          ),
        })
      : '';
  }

  private graphItemAnnouncement(index: number): string {
    return this.localize('graphItemAnnouncement', undefined, {
      item: this.graphItemText(index),
      index: getNumberFormat(this.effectiveLocale).format(index + 1),
      total: getNumberFormat(this.effectiveLocale).format(
        this.graphItemCount()
      ),
    });
  }

  private onGraphItemFocus(index: number): void {
    if (this.normalizedGraphItem(index) < 0) return;
    this.activeGraphItem = index;
    this.graphLiveText = this.graphItemAnnouncement(index);
  }

  private focusGraphItem(index: number): void {
    const normalized = this.normalizedGraphItem(index);
    if (normalized < 0) return;
    this.activeGraphItem = normalized;
    this.graphLiveText = this.graphItemAnnouncement(normalized);
    const generation = ++this.graphFocusGeneration, owner = this.ownerDocument;
    void this.updateComplete.then(() => {
      // A later move, a disconnect or focus the user already took elsewhere wins over this move.
      if (generation !== this.graphFocusGeneration || !this.isConnected || this.ownerDocument !== owner ||
        this.activeGraphItem !== normalized) return;
      if (this.focusIsElsewhere()) return;
      this.focusGraphItemElement(normalized);
    });
  }

  private focusGraphItemElement(index: number): void {
    if (this.renderer === 'canvas') {
      this.renderRoot.querySelector<HTMLElement>('[part="cursor-item"]')?.focus();
      this.scheduleCanvasDraw();
      return;
    }
    this.svgCursorItems[index]?.focus();
  }

  /**
   * The forward physical arrow key (`ArrowRight` in LTR, `ArrowLeft` under
   * `dir="rtl"` — see `effectiveDirection`) moves to the next roving-tabindex item, the
   * backward one to the previous, in flat array order (`simNodes` then
   * `simLinks`) — the same `forwardKey`/`backwardKey` swap this library's
   * other "physical arrow key drives sequential previous/next" components
   * (`<lr-tab-group>`, `<lr-slider>`, `<lr-segmented>`) apply under RTL.
   * `ArrowDown`/`ArrowUp` always mean next/previous regardless of direction.
   */
  private onGraphKeyDown(
    e: KeyboardEvent,
    index: number,
    activate: (e: KeyboardEvent) => void
  ): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (this.selectionMode !== 'multiple' && (e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.onGraphItemFocus(index);
      activate(e);
      const node = index < this.simNodes.length ? this.simNodes[index] : undefined;
      if (node) {
        const now = this.ownerWindow?.performance.now() ?? 0;
        if (
          this.lastKeyActivateNodeId === node.id &&
          now - this.lastKeyActivateTime <= EXPAND_KEY_INTERVAL_MS
        ) {
          this.emit('lr-node-expand', { nodeId: node.id });
          this.lastKeyActivateNodeId = null;
        } else {
          this.lastKeyActivateNodeId = node.id;
          this.lastKeyActivateTime = now;
        }
      }
      return;
    }
    if (shouldIgnoreNavigationKey(e)) return;
    const count = this.graphItemCount();
    if (!count) return;
    const rtl = this.effectiveDirection === 'rtl';
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next = index;
    if (e.key === forwardKey || e.key === 'ArrowDown')
      next = Math.min(count - 1, index + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp')
      next = Math.max(0, index - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    else return;
    e.preventDefault();
    this.focusGraphItem(next);
  }

  override render(): TemplateResult {
    if (this.sourceList || (this.sourceMode && this.sourceComposition.profile?.empty)) return html`<div class="source-layout source-list">${this.renderSourceNavigator()}</div>`;
    const svg = this.view === '2d' && this.renderer === 'svg';
    const result = svg && this.cursorUpdate && this.svgTemplate
      ? this.svgTemplate : this.renderGraph();
    this.svgTemplate = svg ? result : undefined;
    const sceneState = this.sourceScene.state;
    const bindingError = this.sourceBindingError;
    const current = this.sourceAuthority();
    const retryScene = () => {
      if (current() && this.sourceScene.state === sceneState && this.sourceBindingError === bindingError &&
        !sceneState.pending && (sceneState.error || bindingError)) this.requestUpdate();
    };
    const diagram = this.sourceMode && (this.sourceScene.state.pending || this.sourceScene.state.error || this.sourceBindingError)
      ? html`<div part="source-status" aria-busy=${this.sourceScene.state.pending ? 'true' : 'false'}>${this.localize(this.sourceScene.state.pending ? 'loading' : 'graphSourceSceneError')}${!this.sourceScene.state.pending ? html`<button type="button" @click=${retryScene}>${this.localize('retry')}</button>` : nothing}</div>` : result;
    const content = this.sourceMode ? html`<div class="source-layout"><div class="source-diagram">${diagram}</div>${this.renderSourceNavigator()}</div>` : result;
    return html`${content}${svg ? html`<div part="live-region" class="sr-only" aria-hidden="true">${
      this.graphLiveText || (this.normalizedGraphItem() >= 0
        ? this.graphItemAnnouncement(this.normalizedGraphItem()) : '')
    }</div>` : nothing}`;
  }

  private renderGraph(): TemplateResult {
    if (this.graphColumnsBlocked) return html`<div part="base"><p part="error">${this.localize('largeDataInvalid')}</p></div>`;
    const nodeLimit = this.sourceMode || this.graphColumns !== undefined ? undefined : publicCollectionTruncation(this, 'nodes');
    const edgeLimit = this.sourceMode || this.graphColumns !== undefined ? undefined : publicCollectionTruncation(this, 'edges');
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
            style=${styleMap({ '--lr-skeleton-w': `${this.safeWidth}px`, '--lr-skeleton-h': `${this.safeHeight}px` })}
          ></lr-skeleton
          ><span class="sr-only loading-label">${this.localize('loading')}</span
          >${limitNotices}</div>`;
    }
    if (this.loadFailed) {
      return html`<div part="base"><div part="error">${this.localize('graphMissingLibrary')}</div>${limitNotices}</div>`;
    }
    if (!this.graphModel.nodes.length) {
      // Programmatically focusable only, so focus that was on a removed last item stays in the graph.
      return html`<div part="base" tabindex="-1"><div part="empty">${this.localize('noData')}</div>${limitNotices}</div>`;
    }
    if (this.renderer === 'canvas') {
      const hostOwnsGraphSemantics = this.hostOwnsGraphSemantics();
      const index = this.normalizedGraphItem();
      const identity = this.graphItemIdentity(index);
      const node = identity?.kind === 'node' ? this.simNodes[index] : undefined;
      const link = identity?.kind === 'link'
        ? this.navigableLinks()[index - this.linkIndexBase()] : undefined;
      const community = identity?.kind === 'community'
        ? this.visibleCommunities()[index - this.communityIndexBase()] : undefined;
      const activate = (event: MouseEvent | KeyboardEvent) => {
        if (node) this.onNodeClick(node, event);
        else if (link) this.onLinkClick(link, event);
        else if (community) this.onCommunityClick(community.community);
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
            tabindex=${this.graphItemCount() ? '-1' : '0'}
          ></canvas
          ><div part="tooltip" hidden></div
          >${limitNotices}<div part="live-region" class="sr-only" aria-hidden="true"
            >${this.graphLiveText ||
            (this.normalizedGraphItem() >= 0
              ? this.graphItemAnnouncement(this.normalizedGraphItem())
              : '')}</div
          >${this.renderDataList()}<div
            part="cursor-items"
            class="sr-only"
            role="list"
            @keydown=${(event: KeyboardEvent) => {
              if (event.key === 'Escape') this.clearSelection();
            }}
            @focusout=${() => this.scheduleCanvasDraw()}
            >${identity ? html`<div role="listitem" aria-posinset=${index + 1} aria-setsize=${this.graphItemCount()}
              ><!-- hit-area-exempt: offscreen virtual cursor; the canvas owns pointer hit targets. --><button
                part="cursor-item"
                type="button"
                tabindex="0"
                aria-label=${node ? this.nodeAccessibleText(node) : link ? this.linkAccessibleText(link) : this.graphItemText(index)}
                aria-pressed=${identity.kind !== 'community' && this.selectionMode !== 'none'
                  ? String(this.isSelected(identity.kind, identity.id)) : nothing}
                aria-current=${identity.kind !== 'community' ? this.paintedCurrent(identity.kind, identity.id) : nothing}
                @focus=${() => {
                  this.onGraphItemFocus(index);
                  this.scheduleCanvasDraw();
                }}
                @keydown=${(event: KeyboardEvent) => this.onGraphKeyDown(event, index, activate)}
                @click=${activate}
              ></button
            ></div>` : nothing}</div
        ></div>`;
    }
    const navigableIndexByLink = new Map(
      this.navigableLinks().map((link, index) => [link, index])
    );
    const hostOwnsGraphSemantics = this.hostOwnsGraphSemantics();
    return html`<div part="base"
        ><svg
          part="svg"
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
          viewBox="0 0 ${this.safeWidth} ${this.safeHeight}"
          tabindex=${this.graphItemCount() ? '-1' : '0'}
          @click=${(e: MouseEvent) => {
            if (e.target === e.currentTarget) this.clearSelection();
          }}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key === 'Escape') this.clearSelection();
          }}
        >
          <defs>
            <marker
              id=${this.arrowMarkerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
              markerUnits="strokeWidth"
            >
              <path part="arrowhead" d="M 0 0 L 10 5 L 0 10 z"></path>
            </marker>
          </defs>
          <g transform="">
            ${this.visibleCommunities().map((entry, hullIndex) => {
              const itemIndex = this.communityIndexBase() + hullIndex;
              const hull = this.communityHull(entry.members);
              const fill = sanitizeNodeColor(entry.community.color);
              const label = this.localize('graphCommunity', undefined, {
                label: this.communityText(entry.community),
                count: getNumberFormat(this.effectiveLocale).format(
                  entry.members.length
                ),
              });
              return svg`<g>
                <path
                  data-hit-area="hull"
                  aria-hidden="true"
                  focusable="false"
                  d=${hullPathD(hull)}
                  @click=${() => this.onCommunityClick(entry.community)}
                ></path>
                <path
                  part="hull"
                  role="button"
                  tabindex=${
                    this.normalizedGraphItem() === itemIndex ? '0' : '-1'
                  }
                  aria-label=${label}
                  d=${hullPathD(hull)}
                  style=${styleMap(
                    fill ? { '--lr-graph-hull-fill': fill } : {}
                  )}
                  @click=${() => this.onCommunityClick(entry.community)}
                  @focus=${() => this.onGraphItemFocus(itemIndex)}
                  @keydown=${(e: KeyboardEvent) =>
                    this.onGraphKeyDown(e, itemIndex, () =>
                      this.onCommunityClick(entry.community)
                    )}
                ></path>
                <text part="community-label" aria-hidden="true" x=${hullCentroidX(
                  hull
                )} y=${hullTopY(hull) - HULL_PADDING}>${this.communityText(
                entry.community
              )}</text>
              </g>`;
            })}
            ${this.simLinks.map((l) => {
              const navigableIndex = navigableIndexByLink.get(l) ?? -1;
              const interactive = navigableIndex >= 0;
              const itemIndex = interactive
                ? this.linkIndexBase() + navigableIndex
                : -1;
              const coordinates = this.linkCoordinates(l);
              const color = sanitizeNodeColor(l.color);
              const dash = normalizeLinkDash(l.dash);
              const visibleLabel = ownGraphText(l, 'label');
              const labelPos =
                this.withEdgeLabels && visibleLabel
                  ? this.edgeLabelPosition(l)
                  : undefined;
              const hitLineEl = svg`<line
                  data-hit-area="link"
                  ?data-inert=${!interactive}
                  aria-hidden="true"
                  focusable="false"
                  x1=${coordinates.x1}
                  y1=${coordinates.y1}
                  x2=${coordinates.x2}
                  y2=${coordinates.y2}
                  @click=${
                    interactive
                      ? (e: MouseEvent) => this.onLinkClick(l, e)
                      : nothing
                  }
                ></line>`;
              const lineEl = svg`<line
                  part="link"
                  role=${interactive ? 'button' : nothing}
                  tabindex=${
                    interactive
                      ? this.normalizedGraphItem() === itemIndex
                        ? '0'
                        : '-1'
                      : nothing
                  }
                  aria-label=${
                    interactive ? this.linkAccessibleText(l) : nothing
                  }
                  aria-hidden=${interactive ? nothing : 'true'}
                  aria-pressed=${
                    interactive && this.selectionMode !== 'none'
                      ? String(this.isSelected('link', this.linkKey(l)))
                      : nothing
                  }
                  aria-current=${interactive ? this.paintedCurrent('link', this.linkKey(l)) : nothing}
                  ?data-selected=${this.isSelected('link', this.linkKey(l))}
                  ?data-dimmed=${this.isDimmed('link', this.linkKey(l))}
                  stroke-width=${this.safeLinkWidth(l)}
                  stroke-dasharray=${dash ?? nothing}
                  marker-end=${
                    l.directed && this.safeLinkWidth(l) > 0 ? `url(#${this.arrowMarkerId})` : nothing
                  }
                  style=${styleMap(color ? { '--lr-graph-edge-color': color } : {})}
                  x1=${coordinates.x1}
                  y1=${coordinates.y1}
                  x2=${coordinates.x2}
                  y2=${coordinates.y2}
                  @click=${
                    interactive
                      ? (e: MouseEvent) => this.onLinkClick(l, e)
                      : nothing
                  }
                  @focus=${
                    interactive
                      ? () => this.onGraphItemFocus(itemIndex)
                      : nothing
                  }
                  @keydown=${
                    interactive
                      ? (e: KeyboardEvent) =>
                          this.onGraphKeyDown(e, itemIndex, (ev) =>
                            this.onLinkClick(l, ev)
                          )
                      : nothing
                  }
                  @mouseenter=${
                    interactive
                      ? (e: MouseEvent) => this.onLinkEnter(l, e)
                      : nothing
                  }
                  @mouseleave=${
                    interactive
                      ? (e: MouseEvent) => this.onLinkLeave(l, e)
                      : nothing
                  }
                ><title>${this.linkTooltipText(l)}</title></line>`;
              // Only wrap in a <g> when a label will actually be drawn. The internal hit line can
              // remain a sibling, so an unlabeled public <line part="link"> keeps the same parent
              // and consumer-facing part geometry it had before the expanded target was added.
              return labelPos
                ? svg`<g>${hitLineEl}${lineEl}<text part="link-label" aria-hidden="true" text-anchor="middle" x=${labelPos.x} y=${labelPos.y}>${visibleLabel}</text></g>`
                : svg`${hitLineEl}${lineEl}`;
            })}
            ${this.danglingLinks.map((l) => {
              const source = l.source as SimNode;
              const target = l.target as SimNode;
              return svg`<line
                part="link"
                data-dangling
                aria-hidden="true"
                x1=${source.x ?? 0}
                y1=${source.y ?? 0}
                x2=${target.x ?? 0}
                y2=${target.y ?? 0}
              ></line>`;
            })}
            ${this.simNodes.map((n, nodeIndex) => {
              const shape = this.nodeShape(n);
              const fill = this.nodeFill(n);
              const itemIndex = nodeIndex;
              const tabindex =
                this.normalizedGraphItem() === itemIndex ? '0' : '-1';
              const label = this.nodeAccessibleText(n);
              // 'none' renders no <text part="label"> at all, same as withEdgeLabels === false for
              // edge labels; 'zoom' still renders it here and lets the data-node-labels-hidden
              // zoom gate (see updateNodeLabelZoomGate()) hide it via CSS below NODE_LABEL_MIN_ZOOM.
              const visibleLabel =
                this.resolvedNodeLabelsMode === 'none'
                  ? undefined
                  : ownGraphText(n, 'label');
              // Unlike link styling below (which always renders style=${styleMap(...)}, even as
              // an empty string), an untyped/unknown-type node must render with NO style
              // attribute at all -- not just an empty one -- so hasAttribute('style') distinguishes
              // "no fill override" from "fill override present" for consumers/tests probing the DOM.
              // Both node shapes below therefore bind `fill ? styleMap(...) : nothing` inline.
              const title = svg`<title>${this.nodeTooltipText(n)}</title>`;
              const hitEl = svg`<line
                data-hit-area="node"
                aria-hidden="true"
                focusable="false"
                x1=${(n.x ?? 0) - NODE_HIT_SEGMENT_HALF}
                y1=${n.y ?? 0}
                x2=${(n.x ?? 0) + NODE_HIT_SEGMENT_HALF}
                y2=${n.y ?? 0}
                @click=${(e: MouseEvent) => this.onNodeClick(n, e)}
                @dblclick=${(e: MouseEvent) => this.onNodeDblClick(n, e)}
              ></line>`;
              const shapeEl =
                shape === 'circle'
                  ? svg`<circle
                      part="node"
                      role="button"
                      tabindex=${tabindex}
                      aria-label=${label}
                      aria-pressed=${
                        this.selectionMode !== 'none'
                          ? String(this.isSelected('node', n.id))
                          : nothing
                      }
                      aria-current=${this.paintedCurrent('node', n.id)}
                      ?data-selected=${this.isSelected('node', n.id)}
                      ?data-dimmed=${this.isDimmed('node', n.id)}
                      r=${this.nodeRadius(n)}
                      cx=${n.x ?? 0}
                      cy=${n.y ?? 0}
                      style=${styleMap(fill ? { '--lr-graph-node-fill': fill } : {})}
                      @click=${(e: MouseEvent) => this.onNodeClick(n, e)}
                      @dblclick=${(e: MouseEvent) => this.onNodeDblClick(n, e)}
                      @focus=${() => this.onGraphItemFocus(itemIndex)}
                      @keydown=${(e: KeyboardEvent) =>
                        this.onGraphKeyDown(e, itemIndex, (ev) =>
                          this.onNodeClick(n, ev)
                        )}
                      @mouseenter=${(e: MouseEvent) => this.onNodeEnter(n, e)}
                      @mouseleave=${(e: MouseEvent) => this.onNodeLeave(n, e)}
                    >${title}</circle>`
                  : svg`<path
                      part="node"
                      role="button"
                      tabindex=${tabindex}
                      aria-label=${label}
                      aria-pressed=${
                        this.selectionMode !== 'none'
                          ? String(this.isSelected('node', n.id))
                          : nothing
                      }
                      aria-current=${this.paintedCurrent('node', n.id)}
                      ?data-selected=${this.isSelected('node', n.id)}
                      ?data-dimmed=${this.isDimmed('node', n.id)}
                      d=${
                        shape === 'square'
                          ? squarePath(this.nodeRadius(n))
                          : diamondPath(this.nodeRadius(n))
                      }
                      transform="translate(${n.x ?? 0},${n.y ?? 0})"
                      style=${styleMap(fill ? { '--lr-graph-node-fill': fill } : {})}
                      @click=${(e: MouseEvent) => this.onNodeClick(n, e)}
                      @dblclick=${(e: MouseEvent) => this.onNodeDblClick(n, e)}
                      @focus=${() => this.onGraphItemFocus(itemIndex)}
                      @keydown=${(e: KeyboardEvent) =>
                        this.onGraphKeyDown(e, itemIndex, (ev) =>
                          this.onNodeClick(n, ev)
                        )}
                      @mouseenter=${(e: MouseEvent) => this.onNodeEnter(n, e)}
                      @mouseleave=${(e: MouseEvent) => this.onNodeLeave(n, e)}
                    >${title}</path>`;
              return svg`<g>
                ${hitEl}
                ${shapeEl}
                ${
                  visibleLabel
                    ? svg`<text part="label" aria-hidden="true" x=${
                        (n.x ?? 0) + this.nodeRadius(n) + 2
                      } y=${n.y ?? 0}>${visibleLabel}</text>`
                    : ''
                }
                ${
                  n.expandable
                    ? svg`<g part="expand-indicator" aria-hidden="true" transform="translate(${
                        n.x ?? 0
                      },${n.y ?? 0})">
                      <circle r=${EXPAND_BADGE_R} cx=${
                        this.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      } cy=${
                        -this.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      }></circle>
                      <path d="M ${
                        this.nodeRadius(n) * EXPAND_BADGE_OFFSET -
                        EXPAND_BADGE_R / 2
                      } ${-this.nodeRadius(n) * EXPAND_BADGE_OFFSET} L ${
                        this.nodeRadius(n) * EXPAND_BADGE_OFFSET +
                        EXPAND_BADGE_R / 2
                      } ${-this.nodeRadius(n) * EXPAND_BADGE_OFFSET} M ${
                        this.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      } ${
                        -this.nodeRadius(n) * EXPAND_BADGE_OFFSET -
                        EXPAND_BADGE_R / 2
                      } L ${this.nodeRadius(n) * EXPAND_BADGE_OFFSET} ${
                        -this.nodeRadius(n) * EXPAND_BADGE_OFFSET +
                        EXPAND_BADGE_R / 2
                      }"></path>
                    </g>`
                    : ''
                }
              </g>`;
            })}
            <circle
              part="focus-halo"
              aria-hidden="true"
              hidden
              r="0"
              cx="0"
              cy="0"
            ></circle>
          </g>
        </svg
        >${this.renderDataList()}${limitNotices}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-graph': LyraGraph;
  }
}
