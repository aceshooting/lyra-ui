import { CollectionSourceTracker, SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { attributeOf, parentNodeOf } from '../../../internal/safe-dom-read.js';
import { HostChildrenObserver } from '../../../internal/owned-observer.js';
import type { LyraGraphSource } from '../../../data-sources.js';
import { html, nothing, svg, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { AnnouncementSinkController, Announcer } from '../../../internal/announcer.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { FlowAuthoredCards } from './flow-authored-cards.js';
import type { FlowPoint, ResolvedFlowNode } from './flow-geometry.js';
import { finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { normalizeSourcePageNumber } from '../../../internal/source-paging.js';
import {
  horizontalOrientationConverter,
  type LyraOrientation,
} from '../../../internal/shared-unions.js';
import type { LyraVariant } from '../../../internal/variants.js';
import {
  snapshotFlowDecorations,
  snapshotFlowEdges,
  snapshotFlowNodes,
} from '../../../internal/flow-model.js';
import {
  FLOW_PRESENTATION,
  type FlowEdge,
  type FlowLayoutChangeDetail,
  type FlowListEntry,
  type FlowNode,
  type FlowPresentation,
  type FlowRunDecorations,
  type FlowStructureSnapshot,
} from './flow-types.js';
import { styles } from './flow-canvas.styles.js';
import { FlowModelIndex, FlowSelection, type RovingItem } from './flow-model-index.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { FlowViewport, type OwnedAnimationFrame } from './flow-viewport.js';
import { FlowLayoutCoordinator } from './flow-layout-coordinator.js';
import { FlowEditingBridge, FlowListBridge, FlowSourceBridge, renderFlowLoadFailure } from './flow-lazy-bridges.js';
import { FlowKeyboardController } from './flow-keyboard-controller.js';
import {
  flowDecorationOf,
  flowNodeHeading,
  flowNodeRenderer,
  flowStatusName,
  renderFlowEdges,
  renderFlowNodes,
  type FlowNodesRenderOptions,
} from './flow-scene-renderer.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowCanvasInputLimit, LYRA_DEFAULT_flowCanvasLabel, LYRA_DEFAULT_flowCanvasLayoutLimit, LYRA_DEFAULT_flowCanvasSummary, LYRA_DEFAULT_flowConnectCancelled, LYRA_DEFAULT_flowConnectCommitted, LYRA_DEFAULT_flowConnectStarted, LYRA_DEFAULT_flowConnectTarget, LYRA_DEFAULT_flowEdge, LYRA_DEFAULT_flowEdgeList, LYRA_DEFAULT_flowEdgeWithLabel, LYRA_DEFAULT_flowNode, LYRA_DEFAULT_flowNodeAfter, LYRA_DEFAULT_flowNodeDeselected, LYRA_DEFAULT_flowNodeMoved, LYRA_DEFAULT_flowNodeSelected, LYRA_DEFAULT_flowNodeWithStatus, LYRA_DEFAULT_flowPredecessors, LYRA_DEFAULT_flowPredecessorsMore, LYRA_DEFAULT_flowSelectionCleared, LYRA_DEFAULT_flowSourceRecordMatches, LYRA_DEFAULT_flowSourceRevealSourceNode, LYRA_DEFAULT_flowSourceRevealTargetNode, LYRA_DEFAULT_paginationPage } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_flowItemAnnouncement, LYRA_DEFAULT_graphSourceAllRecords, LYRA_DEFAULT_graphSourceBothDirections, LYRA_DEFAULT_graphSourceCoverageAggregate, LYRA_DEFAULT_graphSourceCoverageComplete, LYRA_DEFAULT_graphSourceCoverageNeighborhood, LYRA_DEFAULT_graphSourceDirection, LYRA_DEFAULT_graphSourceEdgeCount, LYRA_DEFAULT_graphSourceEdges, LYRA_DEFAULT_graphSourceIncidentEdges, LYRA_DEFAULT_graphSourceNodeCount, LYRA_DEFAULT_graphSourceNodes, LYRA_DEFAULT_graphSourceRecordMissing, LYRA_DEFAULT_graphSourceRecords, LYRA_DEFAULT_graphSourceRecordsError, LYRA_DEFAULT_graphSourceSceneError, LYRA_DEFAULT_graphSourceShownEdges, LYRA_DEFAULT_graphSourceShownNodes, LYRA_DEFAULT_graphSourceTotals, LYRA_DEFAULT_loading, LYRA_DEFAULT_neighborDirectionIn, LYRA_DEFAULT_neighborDirectionOut, LYRA_DEFAULT_next, LYRA_DEFAULT_noData, LYRA_DEFAULT_previous, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export * from './flow-types.js';
export type FlowCanvasSource = LyraGraphSource<FlowNode, FlowEdge>;

const FLOW_EDGE_TONES: readonly LyraVariant[] = [
  'neutral',
  'brand',
  'success',
  'warning',
  'danger',
];

const ZOOM_MULTIPLIER = 1.2;
/** Predecessors named in full; the rest are counted, so a hub node keeps a speakable name. */
const MAX_NAMED_PREDECESSORS = 5;
const TRANSIENT_KEYS = new Set([
  'activeItemIndex',
  'viewportRevision',
  'connecting',
  'keyboardConnectSourceId',
  'keyboardConnectTargetIndex',
]);

function layoutChanged(changed: PropertyValues): boolean {
  return (
    changed.has('nodes') ||
    changed.has('edges') ||
    changed.has('orientation') ||
    changed.has('layerGap') ||
    changed.has('nodeGap')
  );
}

export interface LyraFlowCanvasEventMap {
  'lr-node-activate': CustomEvent<Readonly<{ nodeId: string }>>;
  'lr-edge-activate': CustomEvent<Readonly<{
    edgeId: string;
    sourceNodeId: string;
    targetNodeId: string;
  }>>;
  'lr-selection-change': CustomEvent<
    Readonly<{ selectedNodeIds: readonly string[]; selectedEdgeIds: readonly string[] }>
  >;
  'lr-node-move': CustomEvent<Readonly<{
    readonly nodeId: string;
    readonly position: Readonly<{ x: number; y: number }>;
    readonly previous: Readonly<{ x: number; y: number }>;
  }>>;
  'lr-connect': CustomEvent<Readonly<{
    source: string;
    target: string;
    sourceHandle: string;
    targetHandle: string;
  }>>;
  'lr-node-add': CustomEvent<Readonly<{
    type: string;
    position: Readonly<{ x: number; y: number }>;
  }>>;
  'lr-selection-delete': CustomEvent<
    Readonly<{ nodeIds: readonly string[]; edgeIds: readonly string[] }>
  >;
  'lr-viewport-change': CustomEvent<Readonly<{ x: number; y: number; zoom: number }>>;
  'lr-layout-change': CustomEvent<FlowLayoutChangeDetail>;
}

/**
 * `<lr-flow-canvas>` — a pannable/zoomable DAG workflow canvas: positions HTML node cards, draws
 * SVG edges between their handles, runs a shared layered auto-layout for unpositioned nodes, and owns
 * all selection/drag/connect interaction. A viewer by default; opt into editor gestures
 * individually via `nodes-draggable`, `connectable`, `droppable`. `nodes` and `edges` remain
 * controlled and are never mutated internally. Node cards and edges outside the viewport are
 * culled, while active/selected nodes, connection targets and their incident edges remain
 * available. Keyboard navigation retains the complete model order and reveals its destination;
 * companions receive the complete admitted geometry. Selection is an internally applied interaction
 * state: `selectedNodeIds`/`selectedEdgeIds` can seed or replace it, and node/edge activation
 * updates those arrays before emitting `lr-selection-change`. Interaction announcements are
 * flushed to the document's shared light-DOM polite sink; mount is silent and repeated identical
 * messages remain separate announcements. `[part="live-region"]` is only an aria-hidden mirror.
 * Turning on `readonly` is a live safety boundary: active pan, node-drag, connect, and palette-drop
 * previews are canceled and their window listeners are retired before later pointer events can
 * commit. Viewport-mutating imperative methods, including `focusNode()`, are inert while readonly;
 * `focusNode(id, { reveal: true })` still moves focus there. Selection and activation of nodes and
 * edges keep working, because they change neither the model nor the zoom.
 *
 * Inside a scrolling page, `cooperative-gestures` leaves a plain wheel and vertical touch swipes to
 * the page. `describe-predecessors` adds the nodes that lead to a node to its accessible name.
 * `presentation="auto"` replaces the pan/zoom surface with a layered list of the same nodes while
 * the canvas is narrow, and `presentation="list"` always does. The list keeps selection, node
 * events, authored cards and arrow-key navigation; it draws no edges and allows no editing. It is
 * meant for small graphs: every node is rendered. It does not apply while `graphSource` is set.
 * Replacing the controlled `nodes` model similarly retires node-drag and connect gestures before
 * their captured ids can outlive that model; background pan remains independent. Node and edge
 * collections reject blank ids and later duplicates at assignment, so the first valid occurrence
 * owns layout, focus, selection, gestures, companion snapshots, and emitted identity. Re-assigning
 * the identical array or record to a model or selection property is a no-op.
 *
 * A `FlowNode` may also set `disabled`, marking it non-actionable: it keeps its position and card
 * content but cannot be selected or activated by click or keyboard, roving-tabindex navigation
 * (arrow keys, Home/End) steps past it instead of landing on it, it cannot be dragged even while
 * `nodes-draggable`, and it is excluded from starting or receiving a new connection while
 * `connectable` -- an edge that already touches a since-disabled node is left alone. Omitted or
 * `false` leaves the node fully actionable.
 *
 * Anchored Lyra overlays in a node's slotted content (a node menu, a tooltip) default to the
 * `fixed` strategy, because a node is translated inside a scaled, clipped world where an `absolute`
 * overlay could never extend past the canvas; a trapped `fixed` overlay opens in the browser top
 * layer where the native Popover API exists. An authored `positioning-strategy`, an ancestor's
 * `--lr-positioning-strategy`, or `::part(node) { --lr-positioning-strategy: absolute }` still
 * wins. Wheel and pointer gestures that start inside such an open overlay stay its own: they
 * neither zoom the canvas nor drag the node.
 *
 * Fallback cards additionally expose a normalized `node-type-<type>` part derived from
 * `FlowNode.type`; wildcard part names are described here rather than published as literal CEM
 * members.
 *
 * @customElement lr-flow-canvas
 * @slot - Consumer-authored node cards matched by `node-id`. Each matching card is assigned to the
 *   generated `node-{id}` slot; a declarative `lr-flow-node` fallback remains in shadow DOM and no
 *   light-DOM nodes are created or removed. Non-matching children are ignored with a warning.
 * @slot top-start - Floating start-side content in the wrapping top overlay rail (e.g. `lr-flow-run-status`).
 * @slot top-end - Floating end-side content in the wrapping top overlay rail.
 * @slot bottom-start - Floating start-side content in the wrapping bottom overlay rail (e.g. `lr-flow-controls`).
 * @slot bottom-end - Floating end-side content in the wrapping bottom overlay rail (e.g. `lr-flow-minimap`).
 * @event lr-node-activate - `detail: { nodeId }`.
 * @event lr-edge-activate - `detail: { edgeId, sourceNodeId, targetNodeId }`.
 * @event lr-selection-change - `detail: { selectedNodeIds, selectedEdgeIds }`. Fired only when the
 *   selection changes: re-activating the sole selected item emits only its activate event.
 * @event lr-node-move - `detail: { nodeId, position, previous }`.
 * @event lr-connect - `detail: { source, target, sourceHandle, targetHandle }`.
 * @event lr-node-add - `detail: { type, position }`.
 * @event lr-selection-delete - `detail: { nodeIds, edgeIds }`; Delete/Backspace on an editable, non-readonly canvas only.
 * @event lr-viewport-change - `detail: { x, y, zoom }`.
 * @event lr-layout-change - `detail: { positions, truncated }`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The root wrapper.
 * @csspart source-navigator - Complete source records and paging controls.
 * @csspart source-controls - Source query and page controls.
 * @csspart source-records - The bounded current records page.
 * @csspart source-record - A record and its scope or endpoint actions.
 * @csspart source-status - Source loading, failure, and total status; also the notice shown when the code for a source or for
 *   the automatic layout could not be loaded.
 * @csspart source-coverage - Exact scene coverage relative to complete source totals.
 * @csspart viewport - The focusable pan/zoom surface.
 * @csspart background - The dotted background grid. A viewport-sized layer behind the world that follows
 *   pan and zoom, so it covers the viewport at any pan distance and zoom.
 * @csspart edges - The edges SVG.
 * @csspart edge - A single edge path.
 * @csspart edge-label - An edge's drawn label.
 * @csspart arrowhead - A tone-matched directed-edge arrowhead marker.
 * @csspart stub - A dangling-edge stub line.
 * @csspart connection-line - The in-progress connect-gesture path.
 * @csspart list - The ordered list of nodes shown instead of the viewport by `presentation`.
 * @csspart list-layer - The nodes of one layer in the list, side by side where they fit.
 * @csspart list-item - One node's list item. Carries `data-layer-start` when it opens a new layer.
 * @csspart list-relation - The text naming the nodes that lead to a list item's node.
 * @csspart node - A node's positioned wrapper. Carries `data-selected` while selected, and
 *   `aria-disabled="true"` while its `FlowNode.disabled` is set.
 * @csspart node-control - The visually hidden, roving selection button for a node. Renders a
 *   genuine `disabled` `<button>` while `FlowNode.disabled` is set.
 * @csspart node-card - The declarative fallback card.
 * @csspart node-card-base - The fallback `lr-flow-node` handle/card row.
 * @csspart node-card-surface - The fallback card's bordered surface.
 * @csspart node-card-header - The fallback card's header row.
 * @csspart node-card-heading - The fallback card's heading.
 * @csspart node-card-status - The fallback card's visible status.
 * @csspart node-card-progress - The fallback card's determinate progress bar.
 * @csspart node-card-body - The fallback card's body.
 * @csspart node-card-toolbar - The fallback card's toolbar.
 * @csspart node-card-handle - Every fallback card handle.
 * @csspart node-card-handle-input - A fallback card input handle.
 * @csspart node-card-handle-output - A fallback card output handle.
 * @csspart edge-hit-area - The transparent wide pointer target behind an edge.
 * @csspart empty - The `lr-empty` shown when `nodes` is empty.
 * @csspart input-limit - A localized notice when nodes, edges, or node data exceed an input safety boundary.
 * @csspart layout-limit - A visible localized notice shown when layered layout reaches its bounded
 *   edge-ordering work limit. Its announcement is sent through the shared light-DOM polite sink.
 * @csspart live-region - An aria-hidden shadow mirror of the current item/gesture announcement;
 *   the actual announcement uses the shared light-DOM polite sink.
 * @csspart edge-list - A visually hidden list of dangling or otherwise unrenderable edges.
 * @csspart overlay-rail - A top or bottom wrapping rail that prevents opposite-corner companions
 *   from overlapping in narrow allocations.
 * @cssprop [--lr-canvas-reserved-height=var(--lr-size-24rem)] - Default host block size, shared
 *   with the pre-upgrade reservation stylesheet. An explicit outer `block-size` still wins.
 * @cssprop [--lr-flow-canvas-list-breakpoint=var(--lr-size-30rem)] - Allocation below which
 *   `presentation="auto"` shows the list. Read again whenever the canvas is resized.
 * @cssprop [--lr-flow-canvas-list-item-size=var(--lr-size-20rem)] - Least inline size of a list item
 *   beside another one of its layer. `100%` keeps every node on its own line.
 * @cssprop [--lr-flow-canvas-grid-size=var(--lr-size-0-5rem)] - Dotted background spacing. The
 *   `grid` property supplies the fallback when this hook is unset; an element or ancestor hook
 *   takes precedence.
 * @cssprop [--lr-flow-canvas-edge-neutral-color=var(--lr-color-border)] - Neutral edge and arrowhead color.
 * @cssprop [--lr-flow-canvas-edge-brand-color=var(--lr-color-brand)] - Brand edge and arrowhead color.
 * @cssprop [--lr-flow-canvas-connection-line-color=var(--lr-color-brand)] - Stroke color of
 *   `[part="connection-line"]`, the in-progress connect-gesture path drawn while dragging a new
 *   connection, independent of a finished edge's own `--lr-flow-canvas-edge-*-color`.
 * @cssprop [--lr-flow-canvas-edge-success-color=var(--lr-color-success)] - Success edge and arrowhead color.
 * @cssprop [--lr-flow-canvas-edge-warning-color=var(--lr-color-warning)] - Warning edge and arrowhead color.
 * @cssprop [--lr-flow-canvas-edge-danger-color=var(--lr-color-danger)] - Danger edge and arrowhead color.
 * @cssprop [--lr-flow-canvas-march-duration=var(--lr-duration-ambient)] - Running-edge march animation duration.
 * @cssprop [--lr-flow-canvas-node-selected-outline-color=var(--lr-color-brand)] - Outline color of a selected node; the
 *   canvas's ring replaces an `lr-flow-node` card's own selected ring.
 * @cssprop [--lr-flow-canvas-node-connect-invalid-outline-color=var(--lr-color-danger)] - Outline color
 *   of a node that is an invalid connect-gesture drop target.
 * @cssprop [--lr-flow-canvas-node-connect-target-outline-color=var(--lr-color-brand)] - Outline color of
 *   a node that is a valid connect-gesture drop target.
 * @cssprop [--lr-flow-canvas-drop-active-outline-color=var(--lr-color-brand)] - Outline color of the
 *   viewport while a palette item is dragged over it (`droppable`).
 * @cssprop [--lr-flow-canvas-node-hover-outline-color=var(--lr-color-border-strong)] - Outline color
 *   of a node's mouse-hover preview of its own `:focus-visible` ring. Unlike the four state-scoped
 *   colors above this one is `:hover`-gated rather than attribute-gated, so a `::part(node):hover`
 *   override would lose to this rule's own higher internal specificity rather than to the
 *   `::part()[attr]` restriction those four work around. Set to `transparent` to opt out.
 * @cssprop [--lr-flow-canvas-node-disabled-opacity=var(--lr-opacity-disabled)] - Opacity of a node whose `FlowNode` entry
 *   sets `disabled`.
 * @cssprop [--lr-flow-canvas-node-fallback-inline-size=calc(var(--lr-size-10rem) + var(--lr-size-1rem))] - Card
 *   inline size assumed for layout and fitting before a node is measured.
 * @cssprop [--lr-flow-canvas-node-fallback-block-size=var(--lr-size-4rem)] - Card block size assumed
 *   for layout and fitting before a node is measured.
 * @status stable
 * @since 4.0.0
 */
export class LyraFlowCanvas extends LyraElement<LyraFlowCanvasEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    flowCanvasInputLimit: LYRA_DEFAULT_flowCanvasInputLimit,
    flowCanvasLabel: LYRA_DEFAULT_flowCanvasLabel,
    flowCanvasLayoutLimit: LYRA_DEFAULT_flowCanvasLayoutLimit,
    flowCanvasSummary: LYRA_DEFAULT_flowCanvasSummary,
    flowConnectCancelled: LYRA_DEFAULT_flowConnectCancelled,
    flowConnectCommitted: LYRA_DEFAULT_flowConnectCommitted,
    flowConnectStarted: LYRA_DEFAULT_flowConnectStarted,
    flowConnectTarget: LYRA_DEFAULT_flowConnectTarget,
    flowEdge: LYRA_DEFAULT_flowEdge,
    flowEdgeList: LYRA_DEFAULT_flowEdgeList,
    flowEdgeWithLabel: LYRA_DEFAULT_flowEdgeWithLabel,
    flowItemAnnouncement: LYRA_DEFAULT_flowItemAnnouncement,
    flowNode: LYRA_DEFAULT_flowNode,
    flowNodeAfter: LYRA_DEFAULT_flowNodeAfter,
    flowNodeDeselected: LYRA_DEFAULT_flowNodeDeselected,
    flowNodeMoved: LYRA_DEFAULT_flowNodeMoved,
    flowNodeSelected: LYRA_DEFAULT_flowNodeSelected,
    flowNodeWithStatus: LYRA_DEFAULT_flowNodeWithStatus,
    flowPredecessors: LYRA_DEFAULT_flowPredecessors,
    flowPredecessorsMore: LYRA_DEFAULT_flowPredecessorsMore,
    flowSelectionCleared: LYRA_DEFAULT_flowSelectionCleared,
    flowSourceRecordMatches: LYRA_DEFAULT_flowSourceRecordMatches,
    flowSourceRevealSourceNode: LYRA_DEFAULT_flowSourceRevealSourceNode,
    flowSourceRevealTargetNode: LYRA_DEFAULT_flowSourceRevealTargetNode,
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
    loading: LYRA_DEFAULT_loading,
    neighborDirectionIn: LYRA_DEFAULT_neighborDirectionIn,
    neighborDirectionOut: LYRA_DEFAULT_neighborDirectionOut,
    next: LYRA_DEFAULT_next,
    noData: LYRA_DEFAULT_noData,
    paginationPage: LYRA_DEFAULT_paginationPage,
    previous: LYRA_DEFAULT_previous,
    retry: LYRA_DEFAULT_retry,
    search: LYRA_DEFAULT_search,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles, srOnly];

  private _graphSource?: FlowCanvasSource;
  #lastRecordStatus?: string;
  // oxlint-disable-next-line no-unused-private-class-members -- read by name through changed.has('sourceState').
  @state() private sourceState = 0;
  // @renderController FlowSourceBridge
  private readonly source = new FlowSourceBridge(this, {
    locale: () => this.effectiveLocale,
    localize: this.localize.bind(this),
    formatNumber: (value) => this.formatLocaleNumber(value),
    acceptPage: (page) => { this._sourcePageNumber = page; },
    bounds: () => this.camera.sourceViewportBounds(),
    invalidate: () => { this.sourceState += 1; },
    sceneChanged: () => {
      this.model.rovingCache = undefined;
      this.layout.renderResolved = undefined;
      this.layout.companionStructure = undefined;
      this.layout.pruneNodeCaches();
      this.layout.scheduleCompanionNotify();
    },
    overviewChanged: () => this.layout.scheduleCompanionNotify(false),
    nodeText: (node) => this.nodeAccessibleText(node),
    edgeText: (edge) => this.edgeAccessibleText(edge),
    activate: (value, additive) => {
      if (value.kind === 'node') this.keyboard.onNodeActivate(value.value, additive);
      else this.keyboard.onEdgeActivate(value.value, additive);
    },
  });

  /** Complete source records and separately bounded positioned viewport scenes. Defined sources
   * override legacy nodes/edges, preserve offscene selection and disable model editing only.
   * Reassign the source (including the same reference) or requestUpdate() after revision changes.
   * Unset restores the latest legacy inputs. @default undefined */
  @property({ attribute: false })
  get graphSource(): FlowCanvasSource | undefined { return this._graphSource; }
  set graphSource(value: FlowCanvasSource | undefined) {
    const old = this._graphSource;
    this._graphSource = value;
    this.#resetFlowSource();
    this.requestUpdate('graphSource', old);
  }
  private _sourcePageNumber = 1;
  /** Global record page, from 1, normalized against sourcePageSize. */
  @property({ converter: blankNumberConverter(1), attribute: 'source-page-number' })
  get sourcePageNumber(): number { return this._sourcePageNumber; }
  set sourcePageNumber(value: number) {
    const old = this._sourcePageNumber;
    this._sourcePageNumber = normalizeSourcePageNumber(value, this._sourcePageSize);
    this.source.pageChanged();
    this.requestUpdate('sourcePageNumber', old);
  }
  private _sourcePageSize = 100;
  /** Source records per page, normalized to 1–500. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' })
  get sourcePageSize(): number { return this._sourcePageSize; }
  set sourcePageSize(value: number) {
    const old = this._sourcePageSize;
    this._sourcePageSize = finiteInteger(value, 100, 1, 500);
    this._sourcePageNumber = 1;
    this.source.pageChanged(true);
    this.requestUpdate('sourcePageSize', old);
  }
  /** Exact active record-query total; null when unavailable. */
  get sourceTotal(): number | null { return this.source.total; }
  get #modelNodes(): readonly FlowNode[] { return this.graphSource === undefined ? this.#nodesSnapshot.read() : this.source.nodes; }
  get #modelEdges(): readonly FlowEdge[] { return this.graphSource === undefined ? this.#edgesSnapshot.read() : this.source.edges; }
  get #hasSource(): boolean { return this.graphSource !== undefined; }

  #resetFlowSource(): void {
    this.#lastRecordStatus = undefined;
    this._sourcePageNumber = 1;
    this.source.reset();
    if (this.#hasSource) this.source.preload();
    this.#cancelModelBoundGestures();
    this.layout.resetSourceCaches();
    this.model.rovingCache = undefined;
    this.model.ensure();
    this.#nodeSelection.resolve(this.#hasSource ? undefined : this.model.nodesById);
    this.#edgeSelection.resolve(this.#hasSource ? undefined : this.model.edgesById);
    this.sourceState += 1;
  }

  /** Reveal a canonical node:<id> or edge:<id> in the complete records navigator, clearing scope. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.source.reveal(key);
  }

  #nodesInputTruncated = false;
  readonly #nodesSnapshot = new SnapshotProperty<readonly FlowNode[]>(Object.freeze([]), (value) => {
    this.#nodesInputTruncated = false;
    this.model.rovingCache = undefined;
    return snapshotFlowNodes(value, () => { this.#nodesInputTruncated = true; });
  });
  #edgesInputTruncated = false;
  readonly #edgesSnapshot = new SnapshotProperty<readonly FlowEdge[]>(Object.freeze([]), (value) => {
    this.#edgesInputTruncated = false;
    this.model.rovingCache = undefined;
    return snapshotFlowEdges(value, () => { this.#edgesInputTruncated = true; });
  });
  /** Controlled node model, deeply snapshotted and frozen at assignment, bounded to the first
   * 10,000 source nodes and a shared 50,000-position nested-data inspection budget per assignment.
   * Metadata copies preserve shared references across nodes. Each record inspects at most 10,000
   * own keys and at most 16 descendant levels; input-limit reports omitted input. Blank ids and later duplicates are omitted
   * first-wins. Assign a new array to update; replacing it cancels active node-drag and pointer/keyboard
   * connect gestures and prunes selected ids that no longer exist. */
  @property({ attribute: false })
  get nodes(): readonly FlowNode[] { return this.#nodesSnapshot.read(); }
  set nodes(value: readonly FlowNode[]) { this.#nodesSnapshot.assign(this, 'nodes', value); }

  /** Controlled edge model, deeply snapshotted and frozen at assignment, bounded to the first
   * 10,000 source edges and a finite nested-data budget. Blank ids and later duplicates are omitted
   * first-wins before every render, action, focus, selection, snapshot, and event path. Assign a
   * new collection to update. */
  @property({ attribute: false })
  get edges(): readonly FlowEdge[] { return this.#edgesSnapshot.read(); }
  set edges(value: readonly FlowEdge[]) { this.#edgesSnapshot.assign(this, 'edges', value); }

  private _orientation: LyraOrientation = 'horizontal';
  /** Downstream layout and handle axis. Horizontal RTL reflects model coordinates while authored,
   * generated and portable fallback cards retain readable content. Invalid runtime/attribute
   * values normalize to horizontal.
   * @default 'horizontal' */
  @property({ reflect: true, converter: horizontalOrientationConverter })
  get orientation(): LyraOrientation { return this._orientation; }
  set orientation(value: LyraOrientation) {
    const previous = this._orientation;
    const next = horizontalOrientationConverter.normalizeReflected(this, 'orientation', value);
    this._orientation = next;
    this.model.rovingCache = undefined;
    if (next !== previous) this.requestUpdate('orientation', previous);
  }
  /** Lets pointer and Ctrl/Cmd+arrow gestures move nodes, emitting `lr-node-move`. */
  @property({ type: Boolean, attribute: 'nodes-draggable' }) nodesDraggable = false;
  /** Lets output-handle drags and the `c` key create connections, emitting `lr-connect`. */
  @property({ type: Boolean }) connectable = false;
  /** Accepts `lr-node-palette` drops, emitting `lr-node-add`. */
  @property({ type: Boolean }) droppable = false;
  /** Freezes pan/zoom/edit gestures and viewport-mutating methods. Enabling it live cancels and
   * rolls back every active gesture before retiring its global listeners. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Shares scrolling with the page: the wheel zooms only while Ctrl or Meta is held (a trackpad
   *  pinch counts), and a vertical touch swipe scrolls the page while a sideways one starts a pan. */
  @property({ type: Boolean, reflect: true, attribute: 'cooperative-gestures' }) cooperativeGestures = false;
  /** Adds the names of the nodes that lead directly to a node to the accessible name of its
   *  control. The first five are named and the rest counted. */
  @property({ type: Boolean, attribute: 'describe-predecessors' }) describePredecessors = false;
  /** Leaves edges out of the arrow-key order and of pointer selection: each stays a named image, and
   *  `selectedEdgeIds` set by the application is still drawn. */
  @property({ type: Boolean, attribute: 'without-edge-selection' }) withoutEdgeSelection = false;
  /** Keeps panning while `readonly`: dragging the background, the wheel, and the arrow keys on the
   *  viewport move over the graph and stop at its ends. Zoom and editing stay locked. With
   *  `cooperativeGestures` a vertical wheel or swipe scrolls the page. */
  @property({ type: Boolean, reflect: true, attribute: 'pan-while-readonly' }) panWhileReadonly = false;
  /** Whether the graph is a pan/zoom surface or a layered list. `auto` shows the list while the
   *  canvas is narrower than `--lr-flow-canvas-list-breakpoint`. Ignored while `graphSource` is set. */
  @property({ converter: FLOW_PRESENTATION }) presentation: FlowPresentation = 'canvas';

  readonly #selectionSources = new CollectionSourceTracker();
  readonly #nodeSelection = new FlowSelection();
  readonly #edgeSelection = new FlowSelection();

  /** Frozen, unique snapshot of at most the first 10,000 valid nonblank node ids. */
  @property({ attribute: false })
  get selectedNodeIds(): readonly string[] { return this.#nodeSelection.ids; }
  set selectedNodeIds(value: readonly string[]) {
    const previous = this.#nodeSelection.ids;
    if (this.#selectionSources.isRebind('selectedNodeIds', value, previous)) return;
    this.#nodeSelection.assign(value);
    this.model.ensure();
    this.#nodeSelection.resolve(this.#hasSource ? undefined : this.model.nodesById);
    this.requestUpdate('selectedNodeIds', previous);
  }

  /** Frozen, unique snapshot of at most the first 10,000 valid nonblank edge ids. */
  @property({ attribute: false })
  get selectedEdgeIds(): readonly string[] { return this.#edgeSelection.ids; }
  set selectedEdgeIds(value: readonly string[]) {
    const previous = this.#edgeSelection.ids;
    if (this.#selectionSources.isRebind('selectedEdgeIds', value, previous)) return;
    this.#edgeSelection.assign(value);
    this.model.ensure();
    this.#edgeSelection.resolve(this.#hasSource ? undefined : this.model.edgesById);
    this.requestUpdate('selectedEdgeIds', previous);
  }

  /** Lowest zoom; invalid values fall back to 0.25 and reversed bounds are sorted. */
  @property({ converter: blankNumberConverter(0.25), attribute: 'min-zoom' }) minZoom = 0.25;
  /** Lowest zoom of the first automatic framing, within `minZoom` and `maxZoom`. A graph too long for
   *  it starts at its first layer instead of being shrunk to fit; `fit()` still frames everything.
   *  Unset, the first framing shows every node. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'initial-min-zoom' }) initialMinZoom?: number;
  /** Highest zoom; invalid values fall back to 2 and reversed bounds are sorted. */
  @property({ converter: blankNumberConverter(2), attribute: 'max-zoom' }) maxZoom = 2;
  /** Snap step, in content px, for drags/nudges/drop positions; `0` disables snapping. Also the
   *  dotted background's base spacing. */
  @property({ converter: blankNumberConverter(8) }) grid = 8;
  /** Auto-layout spacing between layers, in content px. */
  @property({ converter: blankNumberConverter(64), attribute: 'layer-gap' }) layerGap = 64;
  /** Auto-layout spacing between siblings in a layer, in content px. */
  @property({ converter: blankNumberConverter(24), attribute: 'node-gap' }) nodeGap = 24;
  readonly #decorationsSnapshot = new SnapshotProperty<FlowRunDecorations | null>(null,
    (value) => (value == null ? null : snapshotFlowDecorations(value)));
  /** Deeply snapshotted, frozen run decorations, bounded to 10,000 keys and a finite nested-data
   * budget. Invalid statuses and records with unreadable nested fields are omitted independently,
   * retaining valid neighbors. Assign a new record to update. */
  @property({ attribute: false })
  get decorations(): FlowRunDecorations | null { return this.#decorationsSnapshot.read(); }
  set decorations(value: FlowRunDecorations | null) { this.#decorationsSnapshot.assign(this, 'decorations', value); }
  /** Accessible name of the canvas region and viewport; defaults to a localized summary. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  get #effectiveZoomBounds(): { min: number; max: number } {
    const min = finiteRange(this.minZoom, 0.25, 0.001, 1000);
    const max = finiteRange(this.maxZoom, 2, 0.001, 1000);
    return { min: Math.min(min, max), max: Math.max(min, max) };
  }

  get #safeGrid(): number { return finiteRange(this.grid, 8, 0); }
  get #safeLayerGap(): number { return finiteRange(this.layerGap, 64, 0); }
  get #safeNodeGap(): number { return finiteRange(this.nodeGap, 24, 0); }

  readonly #arrowMarkerIds: Readonly<Record<LyraVariant, string>> = {
    neutral: nextId('flow-canvas-arrow-neutral'),
    brand: nextId('flow-canvas-arrow-brand'),
    success: nextId('flow-canvas-arrow-success'),
    warning: nextId('flow-canvas-arrow-warning'),
    danger: nextId('flow-canvas-arrow-danger'),
  };
  readonly #liveRegionId = nextId('flow-canvas-live');
  readonly #announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  /** ARIA idrefs do not cross the shadow boundary: a host `aria-describedby` is projected onto
   *  the focusable `role="group"` viewport, which owns the canvas's accessible name. */
  readonly #hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part="list"]') ??
      this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null,
  );
  private readonly announcer = new Announcer({
    onFlush: (text) => {
      this.#mirrorAnnouncement(text);
      this.#announcements.announcePolite(text);
    },
  });

  @state() private activeItemIndex = 0;
  @state() private viewportRevision = 0;
  @state() private listShown = false;
  #loadFailureShown = false;
  @state() private narrowAllocation = false;
  readonly #listId = nextId('flow-canvas-list-relation');
  // @renderController FlowListBridge
  readonly #list = new FlowListBridge(
    this,
    () => {
      // Applied on the next frame: the list changes the canvas's own height, which an observer
      // callback must not do.
      this.requestOwnerAnimationFrame(() => {
        if (this.isConnected) this.narrowAllocation = this.#list.isNarrow(this.narrowAllocation);
      });
    },
    async () => {
      if (this.isUpdatePending) await super.getUpdateComplete();
      if (!this.isConnected) return false;
      this.requestUpdate('presentation', undefined);
      return super.getUpdateComplete();
    },
    () => this.requestUpdate('listLoad', false),
    () => this.presentation === 'list' || this.presentation === 'auto',
  );
  // Lit calls requestUpdate() from super(), before native private fields exist.
  private explicitRefresh = false;
  #renderEpoch = 0;
  #renderedConnectTargetId?: string;
  @state() private connecting = false;
  @state() private layoutTruncated = false;
  @state() private keyboardConnectSourceId: string | null = null;
  @state() private keyboardConnectTargetIndex = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) {
      this.explicitRefresh = true;
      if (this._graphSource !== undefined) this.#resetFlowSource();
    }
    super.requestUpdate(...args);
  }

  /** Layout positions for nodes with no authored position. */
  private readonly autoPositions = new Map<string, { x: number; y: number }>();
  private readonly model = new FlowModelIndex(this, this.autoPositions, {
    nodes: () => this.#modelNodes,
    edges: () => this.#modelEdges,
    list: () => (this.listShown ? this.#listEntries : undefined),
    reserveNodes: (ids) => {
      const focused = this.#focusedNodeId();
      if (focused) ids.add(focused);
      this.editing.reserveNodes(ids);
      if (this.keyboardConnectSourceId) {
        ids.add(this.keyboardConnectSourceId);
        if (this.#renderedConnectTargetId) ids.add(this.#renderedConnectTargetId);
      }
    },
  });

  #authoredCardObserverGeneration = 0;
  #authoredCardSyncQueued = false;
  readonly #authoredCards = new FlowAuthoredCards(this);
  private readonly camera = new FlowViewport(this, {
    bounds: () => this.#effectiveZoomBounds,
    content: () => this.layout.contentBounds(),
    transformed: (invalidate) => {
      this.layout.scheduleCompanionNotify(false);
      if (invalidate) this.viewportRevision += 1;
    },
    scheduleChange: () => this.#scheduleViewportChange(),
    requestFrame: (callback) => this.requestOwnerAnimationFrame(callback),
    cancelDrag: () => this.editing.endNodeDrag(false),
    moved: () => this.layout.clearPendingFraming(),
  });
  private viewportChangeRaf: OwnedAnimationFrame | null = null;

  private readonly layout = new FlowLayoutCoordinator(
    this,
    this.autoPositions,
    this.camera,
    this.model,
    this.source,
    {
      hasSource: () => this.#hasSource,
      listShown: () => this.listShown,
      modelNodes: () => this.#modelNodes,
      modelEdges: () => this.#modelEdges,
      zoomBounds: () => this.#effectiveZoomBounds,
      initialMinZoom: () => {
        const { min, max } = this.#effectiveZoomBounds;
        return this.initialMinZoom == null ? min : finiteRange(this.initialMinZoom, min, min, max);
      },
      safeLayerGap: () => this.#safeLayerGap,
      safeNodeGap: () => this.#safeNodeGap,
      decorationOf: (id) => flowDecorationOf(this.decorations, id),
      nodeSize: (id) => this.nodeSize(id),
      resolvedNode: (node) => this.resolvedNode(node),
      onViewportRevision: () => { this.viewportRevision += 1; },
      requestOwnerAnimationFrame: (callback) => this.requestOwnerAnimationFrame(callback),
      onFocusNode: (id) => this.focusActiveItem(this.spatialItemIndex('node', id)),
      emitLayoutChange: (positions, truncated) => {
        this.emit('lr-layout-change', Object.freeze({ positions: Object.freeze(positions), truncated }));
      },
      announceLayoutLimit: () => this.announcer.announce(this.localize('flowCanvasLayoutLimit')),
      getLayoutTruncated: () => this.layoutTruncated,
      setLayoutTruncated: (truncated) => { this.layoutTruncated = truncated; },
    },
  );

  private readonly editing = new FlowEditingBridge(this, this.camera, this.model, {
    grid: () => this.#safeGrid,
    dragEdges: (id) => this.layout.buildDragEdgeRefs(id),
    resolve: (node) => this.resolvedNode(node),
    nodeWrappers: this.layout.nodeWrappers,
    move: this.#emitNodeMove.bind(this),
    add: (type, position) => { this.emit('lr-node-add', Object.freeze({ type, position })); },
    connecting: (active) => { this.connecting = active; },
    started: (node) => this.announcer.announce(this.localize('flowConnectStarted', undefined, { label: this.nodeAccessibleText(node) })),
    cancelled: () => this.announcer.announce(this.localize('flowConnectCancelled')),
    connect: (source, target, sourceHandle, targetHandle) =>
      this.keyboard.commitConnection(source, target, sourceHandle, targetHandle),
  });

  private readonly keyboard = new FlowKeyboardController(
    this,
    this.camera,
    this.model,
    this.editing,
    this.source,
    this.layout,
    this.announcer,
    {
      localize: this.localize.bind(this),
      formatLocaleNumber: this.formatLocaleNumber.bind(this),
      emit: this.emit.bind(this) as LyraElement['emit'],
      hasSource: () => this.#hasSource,
      listShown: () => this.listShown,
      modelNodes: () => this.#modelNodes,
      modelEdges: () => this.#modelEdges,
      safeGrid: () => this.#safeGrid,
      resolvedNode: (node) => this.resolvedNode(node),
      nodeAccessibleText: (node) => this.nodeAccessibleText(node),
      nodeControlText: (node) => this.nodeControlText(node),
      edgeAccessibleText: (edge) => this.edgeAccessibleText(edge),
      emitNodeMove: this.#emitNodeMove.bind(this),
      getActiveItemIndex: () => this.activeItemIndex,
      setActiveItemIndex: (index) => { this.activeItemIndex = index; },
      getKeyboardConnectSourceId: () => this.keyboardConnectSourceId,
      setKeyboardConnectSourceId: (sourceId) => { this.keyboardConnectSourceId = sourceId; },
      getKeyboardConnectTargetIndex: () => this.keyboardConnectTargetIndex,
      setKeyboardConnectTargetIndex: (index) => { this.keyboardConnectTargetIndex = index; },
    },
  );

  #stopMotionWatch?: () => void;
  #mirroredViewport = false;

  /** @internal */ protected get measuredSizes() { return this.layout.measuredSizes; }
  /** @internal */ protected get nodeWrappers() { return this.layout.nodeWrappers; }
  /** @internal */ protected get observedNodeEls() { return this.layout.observedNodeEls; }
  /** @internal */ protected get resizeObserver() { return this.layout.resizeObserver; }
  /** @internal */ protected get layoutRaf() { return this.layout.layoutRaf; }
  /** @internal */ protected get companionRaf() { return this.layout.companionRaf; }
  /** @internal */ protected get companionStructure() { return this.layout.companionStructure; }
  /** @internal */ protected set companionStructure(value) { this.layout.companionStructure = value; }
  /** @internal */ protected get renderResolved() { return this.layout.renderResolved; }
  /** @internal */ protected set renderResolved(value) { this.layout.renderResolved = value; }

  constructor() {
    super();
    new HostChildrenObserver(this, {
      attributeFilter: ['node-id'],
      subtree: true,
      onChange: (records) => {
        if (records.some((record) => record.type === 'childList' ? record.target === this : parentNodeOf(record.target) === this)) {
          this.scheduleAuthoredCardReconciliation();
        }
      },
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#stopMotionWatch = observeReducedMotion(this, () => this.#hasSource ? this.requestUpdate('motion', false) : this.requestUpdate());
    const ownerWindow = this.ownerDocument.defaultView;
    this.camera.view = ownerWindow ?? undefined;
    if (ownerWindow) this.announcer.setTimerHost(ownerWindow);
    this.#syncAuthoredCards();
    this.#pushCardPropsAll();
    this.layout.scheduleCompanionNotify();
    if (this.#list.loadFailed || this.editing.loadFailed) {
      this.#list.loadFailed = this.editing.loadFailed = false;
      this.requestUpdate();
    }
    // Reparenting can reconnect without a render. Re-observe the existing wrappers.
    if (this.hasUpdated) {
      // A detached load can finish without notifying this presentation.
      if (this.presentation !== 'canvas') this.requestUpdate('presentation', undefined);
      this.layout.observeNodeWrappers();
      if (this.camera.surface) this.layout.resizeObserver.observe(this.camera.surface);
      if (this.#modelNodes.length > 0) this.layout.scheduleLayoutPass();
    }
  }

  /** Drops card leases and the layout baseline, which belong to one connected period in one document. */
  #releaseOwnerState(): void {
    this.#authoredCardObserverGeneration += 1;
    this.#authoredCardSyncQueued = false;
    this.#authoredCards.restore();
    this.layout.releaseOwnerState();
  }

  override disconnectedCallback(): void {
    if (this.#hasSource) this.#resetFlowSource();
    super.disconnectedCallback();
    this.editing.clearClickSuppression();
    this.#stopMotionWatch?.();
    this.#stopMotionWatch = undefined;
    this.#releaseOwnerState();
    this.announcer.cancel();
    this.#mirrorAnnouncement('');
    this.layout.disconnect();
    this.#list.observeAllocation(false);
    if (this.viewportChangeRaf != null) {
      this.viewportChangeRaf.owner.cancelAnimationFrame(this.viewportChangeRaf.handle);
      this.viewportChangeRaf = null;
    }
    this.camera.cancelWheelFrame();
    this.camera.endPan(false);
    this.editing.endNodeDrag(false);
    this.editing.endConnect();
    this.keyboardConnectSourceId = null;
    this.keyboardConnectTargetIndex = 0;
    this.camera.view = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#hostDescription.adopted();
    if (this.#hasSource) this.#resetFlowSource();
    this.#announcements.adopted();
    this.#releaseOwnerState();
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) this.announcer.setTimerHost(ownerWindow);
    // Rendered handlers and the default-card choice are bound to the previous owner document.
    this.requestUpdate('adopted', false);
    if (this.isConnected) {
      this.scheduleAuthoredCardReconciliation();
      if (this.#modelNodes.length > 0) this.layout.scheduleLayoutPass();
    }
  }

  private requestOwnerAnimationFrame(callback: FrameRequestCallback): OwnedAnimationFrame | null {
    const owner = this.ownerDocument.defaultView;
    if (!owner) return null;
    return { owner, handle: owner.requestAnimationFrame(callback) };
  }

  #mirrorAnnouncement(text: string): void {
    (this.renderRoot as ParentNode | undefined)?.querySelector('[part="live-region"]')?.replaceChildren(text);
  }

  private scheduleAuthoredCardReconciliation(): void {
    const generation = this.#authoredCardObserverGeneration;
    const ownerDocument = this.ownerDocument;
    if (!this.isConnected || this.#authoredCardSyncQueued) return;
    this.#authoredCardSyncQueued = true;
    queueMicrotask(() => {
      if (
        this.#authoredCardObserverGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      )
        return;
      this.#authoredCardSyncQueued = false;
      this.#syncAuthoredCards();
      this.#pushCardPropsAll();
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.keyboard.captureFocusBeforeUpdate();
    this.source.sync();
    if (
      this.hasUpdated &&
      ((changed.has('nodes') && this.#nodesInputTruncated) ||
        (changed.has('edges') && this.#edgesInputTruncated))
    )
      this.#announcements.announcePolite(this.localize('flowCanvasInputLimit'));
    this.model.ensure();
    this.editing.sync();
    if (!this.#hasSource && this.model.hasUnpositionedNodes) this.layout.preloadAutoLayout();
    this.#syncPresentation(changed);
    let transient = !this.explicitRefresh;
    let templateStable = transient;
    let geometryStable = transient;
    for (const key of changed.keys()) {
      if (TRANSIENT_KEYS.has(String(key))) continue;
      transient = false;
      if (key === 'selectedNodeIds' || key === 'selectedEdgeIds' || key === 'decorations') continue;
      templateStable = false;
      if (key === 'minZoom' || key === 'maxZoom' || key === 'readonly') continue;
      geometryStable = false;
      break;
    }
    if (!geometryStable) {
      this.layout.clearFallbackSizes();
      this.layout.renderResolved = undefined;
      this.model.rovingCache = undefined;
    }
    if (!transient) this.layout.companionStructure = undefined;
    if (!templateStable) this.#renderEpoch += 1;
    this.explicitRefresh = false;
    const nodesChanged = changed.has('nodes') || changed.has('graphSource') || changed.has('sourceState');
    if (nodesChanged) {
      this.#cancelModelBoundGestures();
      this.layout.pruneNodeCaches();
      this.#syncAuthoredCards();
      this.#nodeSelection.resolve(this.#hasSource ? undefined : this.model.nodesById);
    }
    if (changed.has('edges')) {
      this.#cancelModelBoundGestures();
      this.#edgeSelection.resolve(this.#hasSource ? undefined : this.model.edgesById);
    }
    if ((changed.has('readonly') && this.readonly) || changed.has('orientation')) {
      this.#cancelActiveGestures();
    }
    if (changed.has('nodesDraggable') && !this.nodesDraggable) this.editing.endNodeDrag(false);
    if (changed.has('connectable') && !this.connectable) {
      this.editing.cancelConnect();
      this.keyboardConnectSourceId = null;
      this.keyboardConnectTargetIndex = 0;
    }
    if (changed.has('droppable') && !this.droppable) {
      this.camera.surface?.removeAttribute('data-drop-active');
    }
    if (changed.has('grid')) this.editing.endNodeDrag(false);
    if (layoutChanged(changed)) this.layout.clearAutoPositionsForUnpositioned();
    if (nodesChanged || changed.has('listShown') || changed.has('selectedNodeIds') || changed.has('decorations') || changed.has('orientation')) {
      this.#pushCardPropsAll(changed, nodesChanged || changed.has('listShown'));
    }
  }

  /** Only report failures for code needed by the current presentation. */
  get #loadFailed(): boolean {
    if (this.#hasSource) return this.source.loadFailed;
    if (this.#list.loadFailed && this.presentation !== 'canvas' && this.#modelNodes.length > 0) return true;
    return !this.listShown && (this.layout.autoLayoutFailed || (!this.readonly && this.editing.loadFailed));
  }

  readonly #retryLoad = (): void => {
    this.#list.loadFailed = false;
    this.editing.loadFailed = false;
    if (!this.listShown) this.camera.surface?.focus({ preventScroll: true });
    this.requestUpdate();
    if (!this.#hasSource) this.layout.scheduleLayoutPass();
  };

  get #listEntries(): readonly FlowListEntry[] {
    return this.#list.entries(this.#modelNodes, this.#modelEdges);
  }

  /** Chooses the presentation before anything reads the roving order, which differs between them. */
  #syncPresentation(changed: PropertyValues): void {
    const wantsList = this.presentation === 'list' || this.presentation === 'auto';
    if (!wantsList) this.#list.loadFailed = false;
    // Keep an explicit list noneditable even while the renderer is unavailable.
    const ready = !wantsList || (!this.#list.loadFailed && this.#list.ensureLoaded());
    if (ready && changed.has('presentation')) {
      const auto = this.presentation === 'auto';
      this.#list.observeAllocation(auto && this.isConnected);
      this.narrowAllocation = auto && this.#list.isNarrow(this.narrowAllocation);
    }
    const shown = !this.#hasSource && this.#modelNodes.length > 0 &&
      (this.presentation === 'list' || (this.presentation === 'auto' && this.narrowAllocation));
    if (shown === this.listShown) return;
    const active = this.model.roving.items[this.activeItemIndex];
    this.#cancelActiveGestures();
    this.listShown = shown;
    this.model.rovingCache = undefined;
    this.activeItemIndex = active ? Math.max(0, this.spatialItemIndex(active.kind, active.id)) : 0;
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = !this.hasUpdated && this.presentation === 'list' && this.shadowRoot?.querySelector('[part="list"]')
      ? this.#list.pendingLoad()
      : undefined;
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.#modelNodes.length === 0 && !this.#hasSource) ensureLazyChildren(this, 'flow-canvas', true);
    this.toggleAttribute('data-list-presentation', this.listShown);
    const loadFailed = this.#loadFailed;
    if (loadFailed && !this.#loadFailureShown) this.#announcements.announcePolite(this.localize('graphSourceSceneError'));
    this.#loadFailureShown = loadFailed;
    if (this.#hasSource) {
      const status = this.source.recordStatus();
      if (this.#lastRecordStatus !== undefined && status && status !== this.#lastRecordStatus) {
        this.#announcements.announcePolite(status);
      }
      this.#lastRecordStatus = status;
    }
    this.keyboard.syncActiveControlAfterUpdate();
    if (changed.has('layoutTruncated')) this.layout.flushLayoutAnnouncement();
    this.layout.observeNodeWrappers();
    const layout = layoutChanged(changed);
    if (layout) this.layout.scheduleLayoutPass();
    const mirrored =
      this.orientation === 'horizontal' &&
      (this.nodes.length > 0 || this.edges.length > 0 || this.layout.hasCompanions) &&
      this.effectiveDirection === 'rtl';
    if (
      mirrored !== this.#mirroredViewport ||
      layout ||
      changed.has('decorations') ||
      changed.has('minZoom') ||
      changed.has('maxZoom') ||
      changed.has('readonly')
    ) {
      this.#mirroredViewport = mirrored;
      this.layout.scheduleCompanionNotify();
    }
    const surface = this.renderRoot.querySelector('[part="viewport"]') as HTMLElement | null;
    if (surface && surface !== this.camera.surface) {
      this.camera.attach(surface, this.renderRoot.querySelector<HTMLElement>('.world'));
      this.layout.resizeObserver.observe(surface);
      this.editing.bindDropTarget(surface);
      this.camera.applyWorldTransform(false);
      this.layout.scheduleGeometryRefresh();
    }
    if (this.#hasSource) {
      this.source.requestScene();
      this.source.requestOverview();
    }
    if (this.layout.hasPendingFraming) queueMicrotask(() => this.layout.flushFraming());
  }

  #syncAuthoredCards(): void {
    this.model.ensure();
    this.#authoredCards.sync(this.model.nodesById);
  }

  #pushCardPropsAll(changed?: PropertyValues, nodesChanged = true): void {
    if (!this.childElementCount) return;
    const selectionChanged = nodesChanged || changed?.has('selectedNodeIds') === true;
    const decorationsChanged = nodesChanged || changed?.has('decorations') === true;
    const orientationChanged = nodesChanged || changed?.has('orientation') === true;
    this.#authoredCards.push({
      nodes: this.#modelNodes,
      nodesChanged,
      handles: !this.listShown,
      decorationsChanged,
      decorationOf: (id) => flowDecorationOf(this.decorations, id),
      orientation: orientationChanged ? this.orientation : undefined,
      selectedNodeIds: selectionChanged ? this.selectedNodeIds : undefined,
    });
  }

  private nodeSize(id: string): { width: number; height: number } {
    return this.layout.computeNodeSize(id);
  }

  private resolvedNode(node: FlowNode): ResolvedFlowNode {
    return this.layout.computeResolvedNode(node);
  }

  private nodeAccessibleText(node: FlowNode): string {
    const named = normalizeLabel(node.accessibleLabel);
    if (named !== undefined) return named;
    return this.localize('flowNode', undefined, { label: flowNodeHeading(node) });
  }

  /** The direct predecessors by the short names their cards show, as one localized list, or `undefined` for a node that starts a path. */
  #predecessorList(node: FlowNode): string | undefined {
    const predecessors = this.model.predecessorsOf(node.id);
    if (!predecessors.length) return undefined;
    const names = predecessors.slice(0, MAX_NAMED_PREDECESSORS)
      .map((from) => normalizeLabel(from.data?.['label']) ?? normalizeLabel(from.accessibleLabel) ?? from.id);
    const rest = predecessors.length - names.length;
    if (rest > 0) {
      names.push(this.localize('flowPredecessorsMore', undefined, {
        count: this.formatLocaleNumber(rest), pluralCount: rest,
      }));
    }
    return getListFormat(this.effectiveLocale, { type: 'conjunction' }).format(names);
  }

  private nodeControlText(node: FlowNode): string {
    const name = this.nodeAccessibleText(node);
    const decoration = flowDecorationOf(this.decorations, node.id);
    const label = decoration
      ? this.localize('flowNodeWithStatus', undefined, { label: name, status: flowStatusName(decoration, this.localize.bind(this)) })
      : name;
    const predecessors = this.describePredecessors ? this.#predecessorList(node) : undefined;
    return predecessors === undefined ? label : this.localize('flowNodeAfter', undefined, { label, predecessors });
  }

  private edgeAccessibleText(edge: FlowEdge): string {
    this.model.ensure();
    const sourceNode = this.model.nodesById.get(edge.source);
    const targetNode = this.model.nodesById.get(edge.target);
    const source = sourceNode ? this.nodeAccessibleText(sourceNode) : edge.source;
    const target = targetNode ? this.nodeAccessibleText(targetNode) : edge.target;
    const label = normalizeLabel(edge.label);
    return label !== undefined
      ? this.localize('flowEdgeWithLabel', undefined, { label, source, target })
      : this.localize('flowEdge', undefined, { source, target });
  }

  /** @internal */ protected onNodesResized(entries: ResizeObserverEntry[]): void { this.layout.onNodesResized(entries); }
  /** @internal */ protected measureNodeWrappers(): void { this.layout.measureNodeWrappers(); }
  /** @internal */ protected setLayoutTruncated(truncated: boolean): void { this.layout.setLayoutTruncated(truncated); }
  /** @internal */ protected buildSnapshot(): FlowStructureSnapshot { return this.layout.buildSnapshot(); }

  /** @internal */ protected spatialItemIndex(kind: 'node' | 'edge', id: string): number { return this.keyboard.spatialItemIndex(kind, id); }
  /** @internal */ protected announceItem(index: number): void { this.keyboard.announceItem(index); }
  /** @internal */ protected onItemFocus(index: number): void { this.keyboard.onItemFocus(index); }
  /** @internal */ protected focusActiveItem(index = this.activeItemIndex): void { this.keyboard.focusActiveItem(index); }
  /** @internal */ protected revealItem(item: RovingItem): void { this.keyboard.revealItem(item); }
  /** @internal */ protected applySelection(kind: 'node' | 'edge', id: string, additive: boolean): void { this.keyboard.applySelection(kind, id, additive); }
  /** @internal */ protected onEdgeActivate(edge: FlowEdge, additive: boolean): void { this.keyboard.onEdgeActivate(edge, additive); }
  /** @internal */ protected nudgeNode(nodeId: string, key: string): void { this.keyboard.nudgeNode(nodeId, key); }
  /** @internal */ protected startKeyboardConnect(sourceId: string): void { this.keyboard.startKeyboardConnect(sourceId); }
  /** @internal */ protected cycleKeyboardConnectTarget(direction: 1 | -1): void { this.keyboard.cycleKeyboardConnectTarget(direction); }
  /** @internal */ protected announceKeyboardConnectTarget(): void { this.keyboard.announceKeyboardConnectTarget(); }
  /** @internal */ protected commitKeyboardConnect(): void { this.keyboard.commitKeyboardConnect(); }
  /** @internal */ protected cancelKeyboardConnect(): void { this.keyboard.cancelKeyboardConnect(); }

  // Pan / zoom / viewport

  get viewport(): Readonly<{ x: number; y: number; zoom: number }> {
    return this.camera.snapshot();
  }
  /**
   * Read-only, derived from the live layout — {@link setViewport} is the mutator. The setter
   * exists and is a documented no-op because this getter's return shape is exactly
   * `setViewport()`'s input shape, which invites `.viewport=${next}` in a Lit template. A
   * getter-only accessor makes that binding throw from inside lit-html's property commit on a
   * *later* render, blaming framework internals rather than the offending line; degrading to a
   * silent ignore is the kinder failure. Mirrors `LyraChart`'s `chartArea`.
   */
  set viewport(_value: Readonly<{ x: number; y: number; zoom: number }>) {
    /* read-only, derived from the live layout; direct writes are silently ignored */
  }

  /** Sets the pan offset (`x`, `y`) and zoom, clamping zoom to the effective bounds, then emits `lr-viewport-change`. Ignored while `readonly`. */
  setViewport(next: { x: number; y: number; zoom: number }): void {
    if (this.readonly) return;
    this.layout.clearPendingFraming();
    this.camera.setViewport(next);
    this.emit('lr-viewport-change', this.camera.snapshot());
  }

  /** Increase viewport zoom around the canvas center, clamped to the effective zoom bounds. */
  zoomIn(): void {
    if (this.readonly) return;
    this.camera.zoomAtCenter(this.camera.zoom * ZOOM_MULTIPLIER);
  }

  /** Decrease viewport zoom around the canvas center, clamped to the effective zoom bounds. */
  zoomOut(): void {
    if (this.readonly) return;
    this.camera.zoomAtCenter(this.camera.zoom / ZOOM_MULTIPLIER);
  }

  /** Restore zoom to 1 while preserving the current pan coordinates. */
  resetZoom(): void {
    if (this.readonly) return;
    this.setViewport({ x: this.camera.panX, y: this.camera.panY, zoom: 1 });
  }

  /** Pans and zooms to frame every node, with optional `padding` around the content. Ignored while `readonly`. */
  fit(options?: { padding?: number | undefined }): void {
    this.layout.fit(options);
  }

  /** Centers the node with the given `id` in the viewport, optionally at `zoom`, and moves focus to it.
   *  Ignored when no such node exists, and while `readonly` unless `reveal` is set: `reveal` keeps the
   *  zoom, pans only when the node is outside the viewport, and so also works on a read-only canvas.
   *  In the list presentation it focuses the node's list item. */
  focusNode(id: string, options?: { zoom?: number | undefined; reveal?: boolean | undefined }): void {
    this.layout.focusNode(id, options);
  }

  /** Converts a viewport client coordinate into content (world) coordinates using the current pan and zoom; returns `{ x: 0, y: 0 }` before the viewport renders. Always finite: a non-finite input or a degenerate viewport yields `0` for that axis, and `-0` is normalized to `0`. */
  toContentPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.camera.measure();
    if (!rect) return { x: 0, y: 0 };
    const { x, y } = this.camera.contentPoint(clientX, clientY, rect);
    return { x: finiteNumber(x, 0) + 0, y: finiteNumber(y, 0) + 0 };
  }

  /** Subscribes to rAF-coalesced structure/viewport snapshots. The viewport includes the finite,
   * sorted `minZoom`/`maxZoom` bounds actually used by canvas zoom operations. */
  registerCompanion(cb: (snapshot: FlowStructureSnapshot) => void): () => void {
    return this.layout.registerCompanion(cb);
  }

  #scheduleViewportChange(): void {
    if (this.#hasSource) this.source.requestScene();
    if (this.viewportChangeRaf != null) return;
    this.viewportChangeRaf = this.requestOwnerAnimationFrame(() => {
      this.viewportChangeRaf = null;
      this.emit('lr-viewport-change', this.camera.snapshot());
    });
  }

  #emitNodeMove(nodeId: string, position: FlowPoint, previous: FlowPoint): void {
    this.emit('lr-node-move', Object.freeze({ nodeId, position: Object.freeze(position), previous: Object.freeze(previous) }));
  }

  #cancelActiveGestures(): void {
    this.camera.endPan(true);
    this.#cancelModelBoundGestures();
    this.camera.surface?.removeAttribute('data-drop-active');
  }

  #cancelModelBoundGestures(): void {
    this.editing.endNodeDrag(false);
    this.editing.cancelConnect();
    this.keyboardConnectSourceId = null;
    this.keyboardConnectTargetIndex = 0;
  }

  #onViewportFocusOut = (): void => this.keyboard.cancelKeyboardConnect();

  #focusedNodeId(): string | undefined {
    for (let element = activeFocusFromHost(this); element && element !== this; element = composedParentElement(element)) {
      const id = attributeOf(element, 'data-node-id');
      if (id && this.layout.nodeWrappers.get(id) === element) return id;
      if (parentNodeOf(element) === this) return attributeOf(element, 'node-id') ?? undefined;
    }
    return undefined;
  }

  #renderList(options: FlowNodesRenderOptions, label: string): TemplateResult | typeof nothing {
    if (this.#list.loadFailed) return nothing;
    const entries = this.#listEntries;
    if (entries.length === 0) return html`<div>${this.localize('loading')}</div>`;
    const renderNode = flowNodeRenderer(options, true);
    return this.#list.render({
      entries,
      label,
      idPrefix: this.#listId,
      relationText: (node) => {
        const predecessors = this.#predecessorList(node);
        return predecessors === undefined ? undefined : this.localize('flowPredecessors', undefined, { predecessors });
      },
      // With `describePredecessors` the control's name already carries the relation.
      renderNode: (node, relationId) => renderNode(node, this.describePredecessors ? undefined : relationId),
    });
  }

  override render(): TemplateResult {
    return this.layout.withFallbackSizes(() => {
      const isEmpty = this.#modelNodes.length === 0;
      const { nodeIndex, edgeIndex } = this.model.roving;
      const activeIndex = this.keyboard.normalizedItemIndex();
      const list = this.listShown;
      const resolvedById = list ? new Map<string, ResolvedFlowNode>() : (this.layout.renderResolved ??= new Map(
        this.#modelNodes.map((n) => [n.id, this.resolvedNode(n)]),
      ));
      this.#renderedConnectTargetId = this.keyboardConnectSourceId
        ? this.model.eligibleConnectTargets(this.keyboardConnectSourceId)[this.keyboardConnectTargetIndex]?.id
        : undefined;
      if (!list) {
        this.model.selectRenderedGeometry(
          resolvedById,
          this.camera,
          this.viewportRevision,
          this.model.roving.items[activeIndex],
        );
      }
      const fallbackEdges = this.model.fallbackEdges;
      const inputLimit = this.#nodesInputTruncated || this.#edgesInputTruncated;
      const authority = this.source.authority();
      const currentEdges = this.#modelEdges;
      const currentNodes = this.#modelNodes;
      const label = normalizeLabel(this.accessibleLabel) ??
        this.localize('flowCanvasSummary', undefined, {
          nodeCount: this.formatLocaleNumber(this.#modelNodes.length),
          edgeCount: this.formatLocaleNumber(this.#modelEdges.length),
        });
      const nodeOptions: FlowNodesRenderOptions = {
        host: this,
        renderedNodes: this.model.renderedNodes,
        resolvedById,
        nodeIndex,
        activeIndex,
        selectedNodeIds: this.selectedNodeIds,
        decorations: this.decorations,
        orientation: this.orientation,
        connectTargetId: this.#renderedConnectTargetId,
        renderEpoch: this.#renderEpoch,
        strings: this.strings,
        isCurrent: () => authority() && this.#modelNodes === currentNodes,
        nodeAccessibleText: (node) => this.nodeControlText(node),
        bindNodeWrapper: (id, element, released) => this.layout.bindNodeWrapper(id, element, released),
        onNodeClick: (e, node) => this.keyboard.onNodeClick(e, node),
        onNodePointerDown: (e, node) => {
          if (!this.listShown) this.editing.onNodePointerDown(e, node);
        },
        onNodeContentKeyDown: (e, nodeId) => this.keyboard.onNodeContentKeyDown(e, nodeId),
        onNodeActivate: (node, additive) => this.keyboard.onNodeActivate(node, additive),
        onItemFocus: (index) => this.keyboard.onItemFocus(index),
        onItemKeyDown: (e, index, activate) => this.keyboard.onItemKeyDown(e, index, activate),
      };
      return html`<div part="base" class=${this.#hasSource ? 'source-mode' : list ? 'list-mode' : ''} role="region" aria-label=${normalizeLabel(this.accessibleLabel) ?? this.localize('flowCanvasLabel')}>
        <div
          part="viewport"
          ?hidden=${list}
          ?data-empty=${isEmpty}
          ?data-editing=${!this.readonly && (this.nodesDraggable || this.connectable)}
          role="group"
          tabindex=${this.readonly && !this.panWhileReadonly && activeIndex >= 0 ? '-1' : '0'}
          aria-label=${label}
          @pointerdown=${isEmpty ? this.camera.startPan : undefined}
          @focusout=${this.#onViewportFocusOut}
        >
          <div
            part="background"
            style=${styleMap({ '--_lr-flow-canvas-grid-size': `${this.#safeGrid || 8}px` })}
            @pointerdown=${this.camera.startPan}
          ></div>
          <div class="world" @pointerdown=${this.editing.onWorldPointerDown}>
            <svg part="edges">
              <defs>
                ${FLOW_EDGE_TONES.map((tone) => svg`
                  <marker
                    id=${this.#arrowMarkerIds[tone]}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                    markerUnits="strokeWidth"
                  >
                    <path part="arrowhead" data-tone=${tone} d="M 0 0 L 10 5 L 0 10 z"></path>
                  </marker>
                `)}
              </defs>
              ${renderFlowEdges({
                host: this,
                renderedEdges: list ? [] : this.model.renderedEdges,
                resolvedById,
                edgeIndex,
                selectable: !this.withoutEdgeSelection,
                activeIndex,
                selectedEdgeIds: this.selectedEdgeIds,
                decorations: this.decorations,
                orientation: this.orientation,
                effectiveDirection: this.effectiveDirection,
                renderEpoch: this.#renderEpoch,
                arrowMarkerIds: this.#arrowMarkerIds,
                edgeWrappers: this.layout.edgeWrappers,
                isCurrent: () => authority() && this.#modelEdges === currentEdges,
                edgeAccessibleText: (edge) => this.edgeAccessibleText(edge),
                onEdgeActivate: (edge, additive) => this.keyboard.onEdgeActivate(edge, additive),
                onItemFocus: (index) => this.keyboard.onItemFocus(index),
                onItemKeyDown: (e, index, activate) => this.keyboard.onItemKeyDown(e, index, activate),
              })}
              ${this.connecting ? svg`<path part="connection-line" d=""></path>` : ''}
            </svg>
            ${isEmpty || list ? nothing : renderFlowNodes(nodeOptions)}
          </div>
          ${isEmpty && !this.#hasSource
            ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
            : nothing}
        </div>
        ${list ? this.#renderList(nodeOptions, label) : nothing}
        ${this.#hasSource ? this.source.renderNavigator() : nothing}
        ${this.#loadFailed
          ? renderFlowLoadFailure((key) => this.localize(key), this.#retryLoad)
          : this.#hasSource ? this.source.renderSceneStatus() : nothing}
        ${!this.#hasSource && (inputLimit || this.layoutTruncated || hasMissingLazyChildren(this))
          ? html`<div class="limits">
              ${renderMissingNotice(this)}
              ${inputLimit
                ? html`<div part="input-limit" role="note">${this.localize('flowCanvasInputLimit')}</div>`
                : nothing}
              ${this.layoutTruncated
                ? html`<div part="layout-limit">${this.localize('flowCanvasLayoutLimit')}</div>`
                : nothing}
            </div>`
          : nothing}
        ${isEmpty
          ? nothing
          : html`
              <div part="live-region" class="sr-only" aria-hidden="true" id=${this.#liveRegionId}></div>
              ${fallbackEdges.length > 0
                ? html`<ul part="edge-list" class="sr-only" aria-label=${this.localize('flowEdgeList')}>
                    ${guard([fallbackEdges, this.#renderEpoch], () => fallbackEdges.map((edge) => html`<li>${this.edgeAccessibleText(edge)}</li>`))}
                  </ul>`
                : nothing}
            `}
        <div part="overlay-rail" data-edge="top">
          <div class="overlay-group" data-align="start"><slot name="top-start"></slot></div>
          <div class="overlay-group" data-align="end"><slot name="top-end"></slot></div>
        </div>
        <div part="overlay-rail" data-edge="bottom">
          <div class="overlay-group" data-align="start"><slot name="bottom-start"></slot></div>
          <div class="overlay-group" data-align="end"><slot name="bottom-end"></slot></div>
        </div>
      </div>`;
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flow-canvas': LyraFlowCanvas;
  }
}
