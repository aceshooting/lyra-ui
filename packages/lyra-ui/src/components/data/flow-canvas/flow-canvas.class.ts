import { CollectionSourceTracker, SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { HostChildrenObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import type { LyraGraphSource } from '../../../data-sources.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { FlowSourceController } from './flow-source-controller.js';
import { html, nothing, svg, type TemplateResult, type SVGTemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { ref } from 'lit/directives/ref.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  AnnouncementSinkController,
  Announcer,
} from '../../../internal/announcer.js';
import { isRtl } from '../../../internal/rtl.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { flowAutoLayout } from './flow-auto-layout.js';
import { FlowAuthoredCards } from './flow-authored-cards.js';
import type { DragEdgeRef } from './flow-drag-edges.js';
import { FlowEditing } from './flow-editing.js';
import { renderFlowNodeCard } from './flow-node-card.js';
import { type FlowPoint, flowEdgeBounds, flowEdgeLabelWidth, flowEdgePath, flowHandlePoint, flowNodeBounds, type ResolvedFlowNode } from './flow-geometry.js';
import { finiteNumber, finiteRange, nearestEnabledIndex } from '../../../internal/numbers.js';
import { normalizeSourcePage, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { isHtmlElement, isSvgElement } from '../../../internal/dom-guards.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraOrientation, LyraToolStatus } from '../../../internal/shared-unions.js';
import type { LyraVariant } from '../../../internal/variants.js';
import {
  DEFAULT_FLOW_INPUTS,
  DEFAULT_FLOW_OUTPUTS,
  snapshotFlowDecorations,
  snapshotFlowEdges,
  snapshotFlowNodes,
} from '../../../internal/flow-model.js';
import type {
  FlowEdge,
  FlowLayoutChangeDetail,
  FlowNode,
  FlowRunDecoration,
  FlowRunDecorations,
  FlowStructureSnapshot,
} from './flow-types.js';
import { styles } from './flow-canvas.styles.js';
import { FlowModelIndex, FlowSelection, type RovingItem } from './flow-model-index.js';
import { composedParentElement, deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { FlowViewport, isFromTopLayerSurface, type OwnedAnimationFrame } from './flow-viewport.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowCanvasInputLimit, LYRA_DEFAULT_flowCanvasLabel, LYRA_DEFAULT_flowCanvasLayoutLimit, LYRA_DEFAULT_flowCanvasSummary, LYRA_DEFAULT_flowConnectCancelled, LYRA_DEFAULT_flowConnectCommitted, LYRA_DEFAULT_flowConnectStarted, LYRA_DEFAULT_flowConnectTarget, LYRA_DEFAULT_flowEdge, LYRA_DEFAULT_flowEdgeList, LYRA_DEFAULT_flowEdgeWithLabel, LYRA_DEFAULT_flowNode, LYRA_DEFAULT_flowNodeDeselected, LYRA_DEFAULT_flowNodeMoved, LYRA_DEFAULT_flowNodeSelected, LYRA_DEFAULT_flowSelectionCleared, LYRA_DEFAULT_flowSourceRecordMatches, LYRA_DEFAULT_flowSourceRevealSourceNode, LYRA_DEFAULT_flowSourceRevealTargetNode, LYRA_DEFAULT_paginationPage } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_flowItemAnnouncement, LYRA_DEFAULT_graphSourceAllRecords, LYRA_DEFAULT_graphSourceBothDirections, LYRA_DEFAULT_graphSourceCoverageAggregate, LYRA_DEFAULT_graphSourceCoverageComplete, LYRA_DEFAULT_graphSourceCoverageNeighborhood, LYRA_DEFAULT_graphSourceDirection, LYRA_DEFAULT_graphSourceEdgeCount, LYRA_DEFAULT_graphSourceEdges, LYRA_DEFAULT_graphSourceIncidentEdges, LYRA_DEFAULT_graphSourceNodeCount, LYRA_DEFAULT_graphSourceNodes, LYRA_DEFAULT_graphSourceRecordMissing, LYRA_DEFAULT_graphSourceRecords, LYRA_DEFAULT_graphSourceRecordsError, LYRA_DEFAULT_graphSourceSceneError, LYRA_DEFAULT_graphSourceShownEdges, LYRA_DEFAULT_graphSourceShownNodes, LYRA_DEFAULT_graphSourceTotals, LYRA_DEFAULT_loading, LYRA_DEFAULT_neighborDirectionIn, LYRA_DEFAULT_neighborDirectionOut, LYRA_DEFAULT_next, LYRA_DEFAULT_noData, LYRA_DEFAULT_previous, LYRA_DEFAULT_retry, LYRA_DEFAULT_search } from '../../../internal/default-strings/shared.generated.js';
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
const DEFAULT_FIT_PADDING = 24;
const NAVIGATION_KEYS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

const TRANSIENT_KEYS = new Set(['activeItemIndex', 'viewportRevision', 'connecting', 'keyboardConnectSourceId', 'keyboardConnectTargetIndex']);

function layoutChanged(changed: PropertyValues): boolean {
  return changed.has('nodes') || changed.has('edges') || changed.has('orientation') ||
    changed.has('layerGap') || changed.has('nodeGap');
}

function toggledSelection(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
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
 * commit. Viewport-mutating imperative methods, including `focusNode()`, are inert while readonly.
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
 * @csspart base - The root wrapper.
 * @csspart source-navigator - Complete source records and paging controls.
 * @csspart source-controls - Source query and page controls.
 * @csspart source-records - The bounded current records page.
 * @csspart source-record - A record and its scope or endpoint actions.
 * @csspart source-status - Source loading, failure, and total status.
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
    flowNodeDeselected: LYRA_DEFAULT_flowNodeDeselected,
    flowNodeMoved: LYRA_DEFAULT_flowNodeMoved,
    flowNodeSelected: LYRA_DEFAULT_flowNodeSelected,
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
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  private _graphSource?: FlowCanvasSource;
  #lastRecordStatus?: string;
  // oxlint-disable-next-line no-unused-private-class-members -- read by name through changed.has('sourceState').
  @state() private sourceState = 0;
  // @renderController FlowSourceController
  private readonly source = new FlowSourceController(this, {
    locale: () => this.effectiveLocale,
    localize: this.localize.bind(this),
    formatNumber: value => this.formatLocaleNumber(value),
    page: size => normalizeSourcePage(this.sourcePage, size),
    pageSize: () => normalizeSourcePageSize(this.sourcePageSize),
    acceptPage: page => { this._sourcePage = page; },
    bounds: () => this.camera.sourceViewportBounds(),
    invalidate: () => { this.sourceState++; },
    sceneChanged: () => {
      this.model.rovingCache = undefined;
      this.renderResolved = undefined;
      this.companionStructure = undefined;
      this.#pruneNodeCaches();
      this.#scheduleCompanionNotify();
    },
    overviewChanged: () => this.#scheduleCompanionNotify(false),
    nodeText: node => this.nodeAccessibleText(node),
    edgeText: edge => this.edgeAccessibleText(edge),
    activate: (value, additive) => {
      if (value.kind === 'node') this.#onNodeActivate(value.value, additive);
      else this.onEdgeActivate(value.value, additive);
    },
  });

  /** Complete source records and separately bounded positioned viewport scenes. Defined sources
   * override legacy nodes/edges, preserve offscene selection and disable model editing only.
   * Reassign the source (including the same reference) or requestUpdate() after revision changes.
   * Unset restores the latest legacy inputs. @default undefined */
  @property({ attribute: false })
  get graphSource(): FlowCanvasSource | undefined { return this._graphSource; }
  set graphSource(value: FlowCanvasSource | undefined) {
    const old = this._graphSource; this._graphSource = value;
    this.#resetFlowSource(); this.requestUpdate('graphSource', old);
  }
  private _sourcePage = 0;
  /** Zero-based global record page, normalized against sourcePageSize. */
  @property({ converter: blankNumberConverter(0), attribute: 'source-page' })
  get sourcePage(): number { return this._sourcePage; }
  set sourcePage(value: number) {
    const old = this._sourcePage;
    this._sourcePage = value;
    this.source.pageChanged();
    this.requestUpdate('sourcePage', old);
  }
  private _sourcePageSize = 100;
  /** Source records per page, normalized to 1–500. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' })
  get sourcePageSize(): number { return this._sourcePageSize; }
  set sourcePageSize(value: number) {
    const old = this._sourcePageSize;
    this._sourcePageSize = value;
    this._sourcePage = 0;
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
    this._sourcePage = 0;
    this.source.reset();
    this.#cancelModelBoundGestures(); this.autoPositions.clear(); this.measuredSizes.clear();
    this.renderResolved = undefined; this.model.rovingCache = undefined; this.companionStructure = undefined;
    this.model.ensure();
    this.#nodeSelection.resolve(this.#hasSource ? undefined : this.model.nodesById);
    this.#edgeSelection.resolve(this.#hasSource ? undefined : this.model.edgesById);
    this.sourceState++;
  }

  /** Reveal a canonical node:<id> or edge:<id> in the complete records navigator, clearing scope. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.source.reveal(key);
  }

  #nodesInputTruncated = false;
  readonly #nodesSnapshot = new SnapshotProperty<readonly FlowNode[]>(Object.freeze([]), value => {
    this.#nodesInputTruncated = false;
    this.model.rovingCache = undefined;
    return snapshotFlowNodes(value, () => { this.#nodesInputTruncated = true; });
  });
  #edgesInputTruncated = false;
  readonly #edgesSnapshot = new SnapshotProperty<readonly FlowEdge[]>(Object.freeze([]), value => {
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
  get nodes(): readonly FlowNode[] {
    return this.#nodesSnapshot.read();
  }
  set nodes(value: readonly FlowNode[]) {
    this.#nodesSnapshot.assign(this, 'nodes', value);
  }

  /** Controlled edge model, deeply snapshotted and frozen at assignment, bounded to the first
   * 10,000 source edges and a finite nested-data budget. Blank ids and later duplicates are omitted
   * first-wins before every render, action, focus, selection, snapshot, and event path. Assign a
   * new collection to update. */
  @property({ attribute: false })
  get edges(): readonly FlowEdge[] {
    return this.#edgesSnapshot.read();
  }
  set edges(value: readonly FlowEdge[]) {
    this.#edgesSnapshot.assign(this, 'edges', value);
  }

  private _orientation: LyraOrientation = 'horizontal';
  /** Downstream layout and handle axis. Horizontal RTL reflects model coordinates while authored,
   * generated and portable fallback cards retain readable content. Invalid runtime/attribute
   * values normalize to horizontal. */
  @property({ reflect: true })
  get orientation(): LyraOrientation {
    return this._orientation;
  }
  set orientation(value: LyraOrientation) {
    const previous = this._orientation;
    const next: LyraOrientation = value === 'vertical' ? 'vertical' : 'horizontal';
    this._orientation = next;
    this.model.rovingCache = undefined;
    if (next !== previous || value !== next) this.requestUpdate('orientation', previous);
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

  readonly #selectionSources = new CollectionSourceTracker();
  readonly #nodeSelection = new FlowSelection();
  readonly #edgeSelection = new FlowSelection();

  /** Frozen, unique snapshot of at most the first 10,000 valid nonblank node ids. */
  @property({ attribute: false })
  get selectedNodeIds(): readonly string[] {
    return this.#nodeSelection.ids;
  }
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
  get selectedEdgeIds(): readonly string[] {
    return this.#edgeSelection.ids;
  }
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
    value => value == null ? null : snapshotFlowDecorations(value));
  /** Deeply snapshotted, frozen run decorations, bounded to 10,000 keys and a finite nested-data
   * budget. Invalid statuses and records with unreadable nested fields are omitted independently,
   * retaining valid neighbors. Assign a new record to update. */
  @property({ attribute: false })
  get decorations(): FlowRunDecorations | null {
    return this.#decorationsSnapshot.read();
  }
  set decorations(value: FlowRunDecorations | null) {
    this.#decorationsSnapshot.assign(this, 'decorations', value);
  }
  /** Accessible name of the canvas region and viewport; defaults to a localized summary. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  get #effectiveZoomBounds(): { min: number; max: number } {
    const min = finiteRange(this.minZoom, 0.25, 0.001, 1000);
    const max = finiteRange(this.maxZoom, 2, 0.001, 1000);
    return { min: Math.min(min, max), max: Math.max(min, max) };
  }

  get #safeGrid(): number {
    return finiteRange(this.grid, 8, 0);
  }

  get #safeLayerGap(): number {
    return finiteRange(this.layerGap, 64, 0);
  }
  get #safeNodeGap(): number {
    return finiteRange(this.nodeGap, 24, 0);
  }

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
    () => this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null,
  );
  private readonly announcer = new Announcer({
    onFlush: (text) => {
      this.#mirrorAnnouncement(text);
      this.#announcements.announcePolite(text);
    },
  });
  @state() private activeItemIndex = 0;
  #focusRequest = 0;
  @state() private viewportRevision = 0;
  // Lit calls requestUpdate() from super(), before native private fields exist.
  private explicitRefresh = false;
  #renderEpoch = 0;
  private renderResolved?: Map<string, ResolvedFlowNode>;
  #activeControl?: HTMLElement | SVGElement;
  #renderedConnectTargetId?: string;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) { this.explicitRefresh = true; if (this._graphSource !== undefined) this.#resetFlowSource(); }
    super.requestUpdate(...args);
  }

  @state() private connecting = false;
  @state() private layoutTruncated = false;
  #hasConnectedLayoutBaseline = false;
  #layoutLimitAnnouncementPending = false;
  @state() private keyboardConnectSourceId: string | null = null;
  @state() private keyboardConnectTargetIndex = 0;

  /** Layout positions for nodes with no authored position. */
  private readonly autoPositions = new Map<string, { x: number; y: number }>();
  private measuredSizes = new Map<string, { width: number; height: number }>();
  private readonly nodeWrappers = new Map<string, HTMLElement>();
  readonly #edgeWrappers = new Map<string, SVGElement>();
  readonly #fallbackSizes = new Map<Element, { width: number; height: number }>();
  #fallbackPassDepth = 0;
  #withFallbackSizes<T>(read: () => T): T {
    this.#fallbackPassDepth++;
    try { return read(); }
    finally { if (--this.#fallbackPassDepth === 0) this.#fallbackSizes.clear(); }
  }
  private readonly model = new FlowModelIndex(this, this.autoPositions, {
    nodes: () => this.#modelNodes,
    edges: () => this.#modelEdges,
    reserveNodes: ids => {
      const focused = this.#focusedNodeId();
      if (focused) ids.add(focused);
      this.editing.reserveNodes(ids);
      if (this.keyboardConnectSourceId) {
        ids.add(this.keyboardConnectSourceId);
        if (this.#renderedConnectTargetId) ids.add(this.#renderedConnectTargetId);
      }
    },
  });

  #bindNodeWrapper(id: string, element: Element | undefined): void {
    const previous = this.nodeWrappers.get(id);
    if (previous && previous !== element) {
      this.resizeObserver.unobserve(previous); this.observedNodeEls.delete(previous);
      this.nodeWrappers.delete(id); this.#fallbackSizes.delete(previous);
    }
    if (element) {
      this.nodeWrappers.set(id, element as HTMLElement);
      this.#observeNodeWrapper(element);
    }
  }

  private readonly resizeObserver = new OwnedResizeObserver(this, entries => this.onNodesResized(entries));
  private readonly observedNodeEls = new Set<Element>();
  #authoredCardObserverGeneration = 0;
  #authoredCardSyncQueued = false;
  readonly #authoredCards = new FlowAuthoredCards(this);
  private layoutRaf: OwnedAnimationFrame | null = null;
  private geometryRaf: OwnedAnimationFrame | null = null;
  private readonly camera = new FlowViewport(this, {
    bounds: () => this.#effectiveZoomBounds,
    transformed: invalidate => {
      this.#scheduleCompanionNotify(false);
      if (invalidate) this.viewportRevision++;
    },
    scheduleChange: () => this.#scheduleViewportChange(),
    requestFrame: callback => this.requestOwnerAnimationFrame(callback),
    cancelDrag: () => this.editing.endNodeDrag(false),
  });
  private viewportChangeRaf: OwnedAnimationFrame | null = null;
  #hasFitOnce = false;
  #pendingFraming?: () => void;

  #flushFraming(): void {
    if (!this.#pendingFraming || !this.camera.sized ||
        (this.#hasSource && !this.source.acceptedScene)) return;
    const frame = this.#pendingFraming;
    this.#pendingFraming = undefined;
    frame();
  }
  private companionStructure?: Pick<FlowStructureSnapshot, 'nodes' | 'edges'>;
  private readonly editing = new FlowEditing(this, this.camera, this.model, {
    grid: () => this.#safeGrid,
    dragEdges: id => this.#buildDragEdgeRefs(id),
    resolve: node => this.resolvedNode(node),
    nodeWrappers: this.nodeWrappers,
    move: this.#emitNodeMove.bind(this),
    add: (type, position) => { this.emit('lr-node-add', Object.freeze({ type, position })); },
    connecting: active => { this.connecting = active; },
    started: node => this.announcer.announce(this.localize('flowConnectStarted', undefined, { label: this.nodeAccessibleText(node) })),
    cancelled: () => this.announcer.announce(this.localize('flowConnectCancelled')),
    connect: this.#commitConnection.bind(this),
  });

  #companionCallbacks = new Set<(snapshot: FlowStructureSnapshot) => void>();
  private companionRaf: OwnedAnimationFrame | null = null;
  #stopMotionWatch?: () => void;
  #mirroredViewport = false;

  constructor() {
    super();
    new HostChildrenObserver(this, {
      attributeFilter: ['node-id'],
      subtree: true,
      onChange: records => {
        if (records.some(record => record.type === 'childList' ? record.target === this : record.target.parentNode === this)) {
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
    this.#scheduleCompanionNotify();
    // Reparenting can reconnect without a render. Re-observe the existing wrappers.
    if (this.hasUpdated) {
      this.#observeNodeWrappers();
      if (this.camera.surface) this.resizeObserver.observe(this.camera.surface);
      if (this.#modelNodes.length > 0) this.#scheduleLayoutPass();
    }
  }

  /** Drops card leases and the layout baseline, which belong to one connected period in one document. */
  #releaseOwnerState(): void {
    this.#authoredCardObserverGeneration++;
    this.#authoredCardSyncQueued = false;
    this.#authoredCards.restore();
    this.#hasConnectedLayoutBaseline = false;
    this.#layoutLimitAnnouncementPending = false;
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
    this.resizeObserver.clear();
    this.observedNodeEls.clear();
    for (const frame of ['geometryRaf', 'layoutRaf', 'companionRaf', 'viewportChangeRaf'] as const) {
      const request = this[frame];
      if (request == null) continue;
      request.owner.cancelAnimationFrame(request.handle);
      this[frame] = null;
    }
    this.camera.cancelWheelFrame();
    this.#pendingFraming = undefined;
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
      if (this.#modelNodes.length > 0) this.#scheduleLayoutPass();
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
      ) {
        return;
      }
      this.#authoredCardSyncQueued = false;
      this.#syncAuthoredCards();
      this.#pushCardPropsAll();
    });
  }

  /** Observe each wrapper once per connected period. */
  #observeNodeWrappers(): void {
    for (const el of this.nodeWrappers.values()) this.#observeNodeWrapper(el);
  }

  #observeNodeWrapper(el: Element): void {
    if (this.observedNodeEls.has(el)) return;
    this.observedNodeEls.add(el);
    this.resizeObserver.observe(el);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.#captureFocusBeforeUpdate();
    this.source.sync();
    if (this.hasUpdated && ((changed.has('nodes') && this.#nodesInputTruncated) ||
      (changed.has('edges') && this.#edgesInputTruncated)))
      this.#announcements.announcePolite(this.localize('flowCanvasInputLimit'));
    this.model.ensure();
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
      this.#fallbackSizes.clear(); this.renderResolved = undefined;
      this.model.rovingCache = undefined;
    }
    if (!transient) this.companionStructure = undefined;
    if (!templateStable) this.#renderEpoch++;
    this.explicitRefresh = false;
    const nodesChanged = changed.has('nodes') || changed.has('graphSource') || changed.has('sourceState');
    if (nodesChanged) {
      this.#cancelModelBoundGestures();
      this.#pruneNodeCaches();
      this.#syncAuthoredCards();
      this.#nodeSelection.resolve(this.#hasSource ? undefined : this.model.nodesById);
    }
    if (changed.has('edges')) {
      this.#cancelModelBoundGestures();
      this.#edgeSelection.resolve(this.#hasSource ? undefined : this.model.edgesById);
    }
    if (
      (changed.has('readonly') && this.readonly) ||
      changed.has('orientation')
    ) {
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
    if (layoutChanged(changed)) {
      for (const node of this.#modelNodes) {
        if (!node.position) this.autoPositions.delete(node.id);
      }
    }
    if (nodesChanged || changed.has('selectedNodeIds') || changed.has('decorations') || changed.has('orientation')) {
      this.#pushCardPropsAll(changed, nodesChanged);
    }
  }

  #pruneNodeCaches(): void {
    this.model.ensure();
    const nodeIds = this.model.nodesById;
    for (const id of this.autoPositions.keys()) {
      if (!nodeIds.has(id)) this.autoPositions.delete(id);
    }
    for (const id of this.measuredSizes.keys()) {
      if (!nodeIds.has(id)) this.measuredSizes.delete(id);
    }
    for (const element of this.observedNodeEls) {
      const id = (element as HTMLElement).dataset['nodeId'];
      if (id && nodeIds.has(id)) continue;
      this.resizeObserver.unobserve(element);
      this.observedNodeEls.delete(element);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.#hasSource) {
      const status = this.source.recordStatus();
      if (this.#lastRecordStatus !== undefined && status && status !== this.#lastRecordStatus) {
        this.#announcements.announcePolite(status);
      }
      this.#lastRecordStatus = status;
    }
    const item = this.model.roving.items[this.#normalizedItemIndex()];
    const next = item && this.#itemControl(item);
    if (this.#activeControl !== next) this.#activeControl?.setAttribute('tabindex', '-1');
    next?.setAttribute('tabindex', '0'); this.#activeControl = next ?? undefined;
    this.#repairFocusAfterUpdate(next ?? null);
    if (changed.has('layoutTruncated') && this.#layoutLimitAnnouncementPending) {
      this.#layoutLimitAnnouncementPending = false;
      if (this.isConnected && this.layoutTruncated) {
        this.announcer.announce(this.localize('flowCanvasLayoutLimit'));
      }
    }
    this.#observeNodeWrappers();
    const layout = layoutChanged(changed);
    if (layout) this.#scheduleLayoutPass();
    const mirrored =
      this.orientation === 'horizontal' &&
      (this.nodes.length > 0 || this.edges.length > 0 || this.#companionCallbacks.size > 0) &&
      this.effectiveDirection === 'rtl';
    if (
      mirrored !== this.#mirroredViewport || layout || changed.has('decorations') ||
      changed.has('minZoom') || changed.has('maxZoom') || changed.has('readonly')
    ) {
      this.#mirroredViewport = mirrored;
      this.#scheduleCompanionNotify();
    }
    const surface = this.renderRoot.querySelector('[part="viewport"]') as HTMLElement | null;
    if (surface && surface !== this.camera.surface) {
      this.camera.attach(surface, this.renderRoot.querySelector<HTMLElement>('.world'));
      this.resizeObserver.observe(surface);
      this.editing.bindDropTarget(surface);
      this.camera.applyWorldTransform(false);
      this.#scheduleGeometryRefresh();
    }
    if (this.#hasSource) {
      // A focused source node updates the roving tab stop. Apply the queued camera request
      // after this render has finished installing the accepted scene's controls.
      if (this.#pendingFraming) queueMicrotask(() => this.#flushFraming());
      this.source.requestScene();
      this.source.requestOverview();
    }
  }

  /** The shadow control that held focus when this update began, and its position among the
   *  source navigator's controls, so a render that removes or disables it can hand focus on. */
  #focusBeforeUpdate?: { element: HTMLElement | SVGElement; navigatorIndex: number };

  #navigatorControls(): (HTMLElement | SVGElement)[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[part="source-navigator"] :is(button, input, select)')];
  }

  #captureFocusBeforeUpdate(): void {
    const focused = shadowFocusTarget(this);
    if (!isHtmlElement(focused) && !isSvgElement(focused)) {
      this.#focusBeforeUpdate = undefined;
      return;
    }
    this.#focusBeforeUpdate = { element: focused, navigatorIndex: this.#navigatorControls().indexOf(focused) };
  }

  /** Focus that sat on a control this render removed or disabled moves to the nearest surviving
   *  equivalent (the current roving item, or a neighbouring navigator control) and finally to the
   *  viewport, instead of falling back to the document body. Focus that already moved elsewhere
   *  is left alone. */
  #repairFocusAfterUpdate(rovingControl: HTMLElement | SVGElement | null): void {
    const before = this.#focusBeforeUpdate;
    this.#focusBeforeUpdate = undefined;
    if (!before) return;
    const { element, navigatorIndex } = before;
    if (element.isConnected && !element.matches(':disabled')) return;
    // A record row's own keyboard navigation hands focus to the destination row once its page
    // loads; repairing in between would take that focus away.
    if (element.hasAttribute('data-source-key')) return;
    const fallbacks: (HTMLElement | SVGElement | null | undefined)[] = [];
    if (navigatorIndex >= 0) {
      const controls = this.#navigatorControls();
      const from = Math.min(navigatorIndex, controls.length);
      fallbacks.push(...controls.slice(from), ...controls.slice(0, from).reverse());
    } else {
      fallbacks.push(rovingControl);
    }
    fallbacks.push(this.camera.surface);
    // After this update settles: focusing a roving control updates the active item, which must
    // schedule its own update rather than one from inside updated().
    const viewport = this.camera.surface;
    queueMicrotask(() => {
      if (!this.isConnected || this.camera.surface !== viewport) return;
      repairUnavailableControlFocus(element as HTMLElement, fallbacks);
    });
  }

  // Card adoption / prop-push

  /** Only authored cards need a slot lease. Default cards stay declarative through hydration. */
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
      decorationsChanged,
      decorationOf: id => this.#decorationOf(id),
      orientation: orientationChanged ? this.orientation : undefined,
      selectedNodeIds: selectionChanged ? this.selectedNodeIds : undefined,
    });
  }

  // Geometry helpers

  private nodeSize(id: string): { width: number; height: number } {
    const measured = this.measuredSizes.get(id);
    if (measured) return measured;
    const ownerWindow = this.ownerDocument?.defaultView;
    const host = this.nodeWrappers.get(id) ?? this;
    const cached = this.#fallbackPassDepth ? this.#fallbackSizes.get(host) : undefined;
    if (cached) return cached;
    const computed = ownerWindow?.getComputedStyle(host);
    // Resolve live rem/em once per host and pass. Ownerless SSR has no viewport to fit.
    const options = { host };
    const customWidth = resolveCssTokenLength(computed?.getPropertyValue('--lr-flow-canvas-node-fallback-inline-size').trim(), options);
    const customHeight = resolveCssTokenLength(computed?.getPropertyValue('--lr-flow-canvas-node-fallback-block-size').trim(), options);
    const width = customWidth ??
      (resolveCssTokenLength(computed?.getPropertyValue('--lr-size-10rem').trim() || '10rem', options) ?? 0) +
      (resolveCssTokenLength(computed?.getPropertyValue('--lr-size-1rem').trim() || '1rem', options) ?? 0);
    const height = customHeight ?? resolveCssTokenLength(computed?.getPropertyValue('--lr-size-4rem').trim() || '4rem', options) ?? 0;
    const size = { width, height };
    if (this.#fallbackPassDepth) this.#fallbackSizes.set(host, size);
    return size;
  }

  private resolvedNode(node: FlowNode): ResolvedFlowNode {
    const pos = this.model.nodePosition(node);
    const size = this.nodeSize(node.id);
    return { node, x: pos.x, y: pos.y, width: size.width, height: size.height };
  }

  private nodeAccessibleText(node: FlowNode): string {
    const named = normalizeLabel(node.accessibleLabel);
    if (named !== undefined) return named;
    return this.localize('flowNode', undefined, { label: this.#nodeHeading(node) });
  }

  /** The visible and spoken node name: a blank or whitespace-only `data.label` falls back to the
   *  id, so a node never renders an empty heading or an unnamed control. */
  #nodeHeading(node: FlowNode): string {
    return normalizeLabel(node.data?.['label']) ?? node.id;
  }

  #nodeTextForId(id: string): string {
    const node = this.model.nodesById.get(id);
    return node ? this.nodeAccessibleText(node) : id;
  }

  private edgeAccessibleText(edge: FlowEdge): string {
    this.model.ensure();
    const source = this.#nodeTextForId(edge.source);
    const target = this.#nodeTextForId(edge.target);
    const label = normalizeLabel(edge.label);
    return label !== undefined
      ? this.localize('flowEdgeWithLabel', undefined, { label, source, target })
      : this.localize('flowEdge', undefined, { source, target });
  }

  // Auto-layout

  private onNodesResized(entries: ResizeObserverEntry[]): void {
    const changedIds: string[] = [];
    if (!this.#hasSource && !this.#hasFitOnce && this.camera.sized)
      this.#scheduleLayoutPass();
    for (const entry of entries) {
      if (entry.target === this.camera.surface) {
        if (this.#hasSource || this.#hasFitOnce) this.#flushFraming();
        if (this.#hasSource) this.source.requestScene();
        this.#scheduleGeometryRefresh();
        this.#scheduleCompanionNotify(false);
        continue;
      }
      if ((entry.target as HTMLElement).checkVisibility?.({ contentVisibilityAuto: true }) === false) continue;
      const id = (entry.target as HTMLElement).dataset['nodeId'];
      if (!id) continue;
      const box = entry.borderBoxSize?.[0];
      const width = box ? box.inlineSize : entry.contentRect.width;
      const height = box ? box.blockSize : entry.contentRect.height;
      const prev = this.measuredSizes.get(id);
      if (!prev || prev.width !== width || prev.height !== height) {
        this.measuredSizes.set(id, { width, height });
        (entry.target as HTMLElement).style.containIntrinsicSize = `auto ${width}px auto ${height}px`;
        changedIds.push(id);
      }
    }
    if (changedIds.length > 0) {
      if (!this.model.hasUnpositionedNodes && this.renderResolved && this.model.nodeViewportIndex && this.model.edgeViewportIndex) {
        const edges = new Set<string>();
        for (const id of changedIds) {
          const node = this.model.nodesById.get(id);
          if (!node) continue;
          const resolved = this.resolvedNode(node);
          this.renderResolved.set(id, resolved);
          this.model.nodeViewportIndex.update(node, flowNodeBounds(resolved));
          for (const edge of this.model.nodeIncidentEdges.get(id) ?? []) edges.add(edge);
        }
        for (const id of edges) {
          const edge = this.model.edgesById.get(id);
          const bounds = edge && flowEdgeBounds(edge, this.renderResolved);
          if (edge && bounds) this.model.edgeViewportIndex.update(edge, bounds);
        }
        this.#scheduleGeometryRefresh();
      } else this.#scheduleLayoutPass();
      this.#scheduleCompanionNotify();
    }
  }

  #scheduleGeometryRefresh(): void {
    if (!this.isConnected || this.geometryRaf != null) return;
    this.geometryRaf = this.requestOwnerAnimationFrame(() => {
      this.geometryRaf = null;
      if (this.isConnected) this.viewportRevision++;
    });
  }

  /** Captures rendered wrapper boxes before the first layout request. This is also the no-
   * ResizeObserver path, so a controlled host never receives a preliminary 16px-assumed layout. */
  private measureNodeWrappers(): void {
    const wrappers = [...this.nodeWrappers.values()];
    const visibility = wrappers.map(wrapper => wrapper.style.contentVisibility);
    for (const wrapper of wrappers) wrapper.style.contentVisibility = 'visible';
    try {
      // Read every size first, then write: an interleaved style write would force one layout per node.
      const measured: Array<readonly [HTMLElement, string, number, number]> = [];
      for (const wrapper of wrappers) {
        const id = wrapper.dataset['nodeId'];
        if (!id) continue;
        let width = wrapper.offsetWidth;
        let height = wrapper.offsetHeight;
        if (!width || !height) {
          const rect = wrapper.getBoundingClientRect();
          const zoom = Math.max(this.camera.zoom, Number.EPSILON);
          width ||= rect.width / zoom;
          height ||= rect.height / zoom;
        }
        if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) measured.push([wrapper, id, width, height]);
      }
      for (const [wrapper, id, width, height] of measured) {
        this.measuredSizes.set(id, { width, height });
        wrapper.style.containIntrinsicSize = `auto ${width}px auto ${height}px`;
      }
    } finally { wrappers.forEach((wrapper, index) => { wrapper.style.contentVisibility = visibility[index]!; }); }
  }

  #scheduleLayoutPass(): void {
    if (this.#hasSource) { this.#scheduleGeometryRefresh(); return; }
    if (!this.isConnected || this.layoutRaf != null) return;
    this.layoutRaf = this.requestOwnerAnimationFrame(() => {
      this.layoutRaf = null;
      if (!this.isConnected) return;
      this.measureNodeWrappers();
      this.#runAutoLayoutIfNeeded();
      this.requestUpdate();
      this.#flushFraming();
      if (!this.#hasFitOnce) this.#hasFitOnce = this.#applyFit();
    });
  }

  /** The first completed connected layout establishes the live-region baseline. A visible limit
   * notice and `lr-layout-change` still report that result; only subsequent false-to-true changes
   * are announcements. */
  private setLayoutTruncated(truncated: boolean): void {
    const previous = this.layoutTruncated;
    this.layoutTruncated = truncated;
    if (!truncated) this.#layoutLimitAnnouncementPending = false;
    if (!this.isConnected || this.#modelNodes.length === 0) return;
    if (!this.#hasConnectedLayoutBaseline) {
      this.#hasConnectedLayoutBaseline = true;
      return;
    }
    if (!previous && truncated) this.#layoutLimitAnnouncementPending = true;
  }

  /** Lays out the nodes that declare no `position` and reports the result. A no-op when all declare one. */
  #runAutoLayoutIfNeeded(): void {
    return this.#withFallbackSizes(() => {
    if (this.#hasSource) return;
    this.#fallbackSizes.clear();
    this.model.ensure();
    if (!this.model.hasUnpositionedNodes) {
      this.setLayoutTruncated(false);
      return;
    }
    const result = flowAutoLayout({
      nodes: this.#modelNodes,
      nodeIds: this.model.nodesById,
      edges: this.#modelEdges,
      orientation: this.orientation,
      nodeGap: this.#safeNodeGap,
      layerGap: this.#safeLayerGap,
      sizeOf: id => this.nodeSize(id),
    });
    for (const [id, point] of result.positions) this.autoPositions.set(id, Object.freeze(point));
    this.model.rovingCache = undefined;
    this.setLayoutTruncated(result.truncated);
    if (result.positions.size) {
      // fromEntries creates an own data property even for a node named __proto__.
      const positions = Object.fromEntries(result.positions);
      this.emit(
        'lr-layout-change',
        Object.freeze({ positions: Object.freeze(positions), truncated: result.truncated }),
      );
    }
    });
  }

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
    this.#pendingFraming = undefined;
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
    if (this.readonly) return;
    this.#pendingFraming = undefined;
    if (!this.camera.sized) {
      this.#pendingFraming = () => this.fit(options);
      return;
    }
    if (this.#applyFit(options?.padding)) this.#hasFitOnce = true;
  }

  /** Frames every node; false while there is nothing to frame or no rendered viewport. */
  #applyFit(requestedPadding = DEFAULT_FIT_PADDING): boolean {
    return this.#withFallbackSizes(() => {
      this.#fallbackSizes.clear();
      const rect = this.camera.measure();
      if (!rect?.width || !rect.height) return false;
      const world = this.#hasSource ? this.source.world : undefined;
      if (this.#hasSource ? !world : !this.#modelNodes.length) return false;
      let minX = world?.x ?? Infinity;
      let minY = world?.y ?? Infinity;
      let maxX = world ? minX + world.width : -Infinity;
      let maxY = world ? minY + world.height : -Infinity;
      if (!world) {
        for (const node of this.#modelNodes) {
          const resolved = this.resolvedNode(node);
          minX = Math.min(minX, resolved.x);
          minY = Math.min(minY, resolved.y);
          maxX = Math.max(maxX, resolved.x + resolved.width);
          maxY = Math.max(maxY, resolved.y + resolved.height);
        }
      }
      const transform = fitTransform(
        { minX, minY, maxX, maxY },
        rect,
        finiteRange(requestedPadding, DEFAULT_FIT_PADDING, 0),
        this.#effectiveZoomBounds,
        { minimumAvailableSize: 0, invalidZoomFallback: 1, centerWithMinimumExtent: true },
      );
      this.camera.frame(transform.x, transform.y, transform.zoom);
      return true;
    });
  }

  /** Centers the node with the given `id` in the viewport, optionally at `zoom`, and moves focus to it. Ignored while `readonly` or when no such node exists. */
  focusNode(id: string, options?: { zoom?: number | undefined }): void {
    if (this.readonly) return;
    this.#pendingFraming = undefined;
    const rect = this.camera.measure();
    if (!rect?.width || !rect.height) {
      this.#pendingFraming = () => this.focusNode(id, options);
      return;
    }
    const node = this.model.nodeOf(id);
    if (!node) return;
    this.#hasFitOnce = true;
    const resolved = this.resolvedNode(node);
    const viewW = rect.width;
    const viewH = rect.height;
    const zoom = options?.zoom != null ? this.camera.clampZoom(options.zoom) : this.camera.zoom;
    // Under RTL a node is placed from the world's inline start (its right edge), the same
    // centre revealItem() uses.
    const centerX = resolved.x + resolved.width / 2;
    this.camera.frame(viewW / 2 - centerX * zoom, viewH / 2 - (resolved.y + resolved.height / 2) * zoom, zoom);
    this.focusActiveItem(this.spatialItemIndex('node', id));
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
    this.#companionCallbacks.add(cb);
    this.#scheduleCompanionNotify();
    return () => {
      this.#companionCallbacks.delete(cb);
    };
  }

  #scheduleCompanionNotify(structural = true): void {
    if (structural) this.companionStructure = undefined;
    if (!this.isConnected || this.companionRaf != null || this.#companionCallbacks.size === 0) return;
    const request = this.requestOwnerAnimationFrame(() => {
      if (this.companionRaf !== request) return;
      this.companionRaf = null;
      if (!this.isConnected || this.ownerDocument.defaultView !== request?.owner) return;
      // Each observer receives its own frozen snapshot; the deeply frozen nodes/edges are shared.
      for (const cb of [...this.#companionCallbacks]) {
        try {
          cb(this.buildSnapshot());
        } catch {
          // One failing companion must not starve the others.
        }
      }
    });
    this.companionRaf = request;
  }

  private buildSnapshot(): FlowStructureSnapshot {
    return this.#withFallbackSizes(() => {
    this.#fallbackSizes.clear();
    const rect = this.camera.measure();
    const bounds = this.#effectiveZoomBounds;
    this.companionStructure ??= {
      nodes: Object.freeze(this.#modelNodes.map((n) => {
        const resolved = this.renderResolved?.get(n.id) ?? this.resolvedNode(n);
        const decoration = this.#decorationOf(n.id);
        return Object.freeze({
          id: n.id,
          x: resolved.x,
          y: resolved.y,
          width: resolved.width,
          height: resolved.height,
          status: decoration?.status,
          ...(decoration?.statusVariant ? { statusVariant: decoration.statusVariant } : {}),
        });
      })),
      edges: Object.freeze(this.#modelEdges.map((e) => Object.freeze({
        id: e.id,
        source: e.source,
        target: e.target,
        status: this.#decorationOf(e.id)?.status,
      }))),
    };
    return Object.freeze({
      ...this.companionStructure,
      ...(this.#hasSource && this.source.world && this.source.acceptedScene ? { source: Object.freeze({
        coverage: this.source.acceptedScene.coverage, total: this.source.acceptedScene.total,
        worldBounds: this.source.world, overview: this.source.overview,
      }) } : {}),
      viewport: Object.freeze({
        x: this.camera.panX,
        y: this.camera.panY,
        zoom: this.camera.zoom,
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
        minZoom: bounds.min,
        maxZoom: bounds.max,
      }),
      locked: this.readonly,
      orientation: this.orientation,
      layerGap: this.#safeLayerGap,
      nodeGap: this.#safeNodeGap,
    });
    });
  }

  #scheduleViewportChange(): void {
    if (this.#hasSource) this.source.requestScene();
    if (this.viewportChangeRaf != null) return;
    this.viewportChangeRaf = this.requestOwnerAnimationFrame(() => {
      this.viewportChangeRaf = null;
      this.emit('lr-viewport-change', this.camera.snapshot());
    });
  }

  // Selection, activation, roving focus

  /** Clamps to the nearest enabled roving stop, preferring forward then backward. */
  #normalizedItemIndex(index = this.activeItemIndex): number {
    const items = this.model.roving.items;
    return nearestEnabledIndex(index, items.length, (at) => items[at]!.disabled === true);
  }

  #itemAccessibleText(item: { kind: 'node' | 'edge'; id: string }): string {
    this.model.ensure();
    if (item.kind === 'node') {
      const node = this.model.nodesById.get(item.id);
      return node ? this.nodeAccessibleText(node) : '';
    }
    const edge = this.model.edgesById.get(item.id);
    return edge ? this.edgeAccessibleText(edge) : '';
  }

  private spatialItemIndex(kind: 'node' | 'edge', id: string): number {
    const { nodeIndex, edgeIndex } = this.model.roving;
    return (kind === 'node' ? nodeIndex : edgeIndex).get(id) ?? -1;
  }

  private announceItem(index: number): void {
    const item = this.model.roving.items[index];
    if (!item) return;
    this.announcer.announce(
      this.localize('flowItemAnnouncement', undefined, {
        item: this.#itemAccessibleText(item),
        index: this.formatLocaleNumber(index + 1),
        total: this.formatLocaleNumber(this.model.roving.items.length),
      }),
    );
  }

  private onItemFocus(index: number): void {
    if (this.#normalizedItemIndex(index) < 0) return;
    // Leaving the source cancels keyboard connect before Enter can commit a hidden link.
    const sourceId = this.keyboardConnectSourceId;
    if (sourceId) {
      const item = this.model.roving.items[index];
      if (item?.kind !== 'node' || item.id !== sourceId) this.cancelKeyboardConnect();
    }
    this.activeItemIndex = index;
    this.announceItem(index);
  }

  #itemControl(item: RovingItem) {
    return item.kind === 'node'
      ? this.nodeWrappers.get(item.id)?.querySelector<HTMLElement>('[part="node-control"]')
      : this.#edgeWrappers.get(item.id)?.querySelector<SVGElement>('[part="edge"]');
  }

  private focusActiveItem(index = this.activeItemIndex): void {
    const normalized = this.#normalizedItemIndex(index);
    if (normalized < 0) return;
    this.activeItemIndex = normalized;
    this.announceItem(normalized);
    // Roving order is spatial. Resolve by id because DOM order follows the input.
    const item = this.model.roving.items[normalized]!;
    this.revealItem(item);
    // Only the newest request focuses, and only while this canvas stays in the same document.
    const request = ++this.#focusRequest;
    const owner = this.ownerDocument;
    void this.updateComplete.then(() => {
      if (request !== this.#focusRequest || !this.isConnected || this.ownerDocument !== owner) return;
      this.#itemControl(item)?.focus();
    });
  }

  private revealItem(item: RovingItem): void {
    const node = item.kind === 'node' ? this.model.nodesById.get(item.id) : undefined;
    const edge = item.kind === 'edge' ? this.model.edgesById.get(item.id) : undefined;
    const source = node ?? (edge ? this.model.nodesById.get(edge.source) : undefined);
    if (!source || !this.camera.surface) return;
    const box = this.resolvedNode(source);
    const target = edge && this.model.nodesById.get(edge.target);
    const targetBox = target ? this.resolvedNode(target) : box;
    const x = (box.x + box.width / 2 + targetBox.x + targetBox.width / 2) / 2;
    const y = (box.y + box.height / 2 + targetBox.y + targetBox.height / 2) / 2;
    this.camera.reveal(x, y);
  }

  #activationAuthority(): () => boolean {
    const nodes = this.#modelNodes, edges = this.#modelEdges;
    const current = this.source.authority();
    return () => current() && this.#modelNodes === nodes && this.#modelEdges === edges;
  }

  #emitSelectionChange(): void {
    this.emit(
      'lr-selection-change',
      Object.freeze({
        selectedNodeIds: Object.freeze([...this.selectedNodeIds]),
        selectedEdgeIds: Object.freeze([...this.selectedEdgeIds]),
      }),
    );
  }

  private applySelection(kind: 'node' | 'edge', id: string, additive: boolean): void {
    const current = this.source.authority();
    if (!current()) return;
    // Re-activating the sole selected item changes nothing; its activate event already fired.
    const own = kind === 'node' ? 'selectedNodeIds' : 'selectedEdgeIds';
    const other = kind === 'node' ? 'selectedEdgeIds' : 'selectedNodeIds';
    const ids = this[own];
    if (!additive && ids.length === 1 && ids[0] === id && !this[other].length) return;
    this[own] = additive ? toggledSelection(ids, id) : [id];
    if (!additive) this[other] = [];
    this.#emitSelectionChange();
    if (!current()) return;
    const selected = this[own].includes(id);
    const label = this.#itemAccessibleText({ kind, id });
    this.announcer.announce(this.localize(selected ? 'flowNodeSelected' : 'flowNodeDeselected', undefined, { label }));
  }

  #clearSelection(): void {
    if (this.selectedNodeIds.length === 0 && this.selectedEdgeIds.length === 0) return;
    this.selectedNodeIds = [];
    this.selectedEdgeIds = [];
    this.#emitSelectionChange();
    this.announcer.announce(this.localize('flowSelectionCleared'));
  }

  #deleteSelection(): void {
    if (this.#hasSource || this.readonly) return;
    if (!this.nodesDraggable && !this.connectable && !this.droppable) return;
    if (this.selectedNodeIds.length === 0 && this.selectedEdgeIds.length === 0) return;
    this.emit(
      'lr-selection-delete',
      Object.freeze({
        nodeIds: Object.freeze([...this.selectedNodeIds]),
        edgeIds: Object.freeze([...this.selectedEdgeIds]),
      }),
    );
  }

  /** Guard every activation path, including a direct click on the hidden button. */
  #onNodeActivate(node: FlowNode, additive: boolean): void {
    if (node.disabled) return;
    const current = this.#activationAuthority();
    if (!current()) return;
    this.emit('lr-node-activate', Object.freeze({ nodeId: node.id }));
    if (current()) this.applySelection('node', node.id, additive);
  }

  #onNodeClick(event: MouseEvent, node: FlowNode): void {
    // The click a browser synthesizes after a node drag is not an activation.
    if (this.editing.suppressesClick(event)) return;
    if (this.editing.startedOnAction(event, event.currentTarget)) {
      event.stopPropagation();
      return;
    }
    this.#onNodeActivate(node, event.ctrlKey || event.metaKey);
  }

  private onEdgeActivate(edge: FlowEdge, additive: boolean): void {
    const current = this.#activationAuthority();
    if (!current()) return;
    this.emit(
      'lr-edge-activate',
      Object.freeze({
        edgeId: edge.id,
        sourceNodeId: edge.source,
        targetNodeId: edge.target,
      }),
    );
    if (current()) this.applySelection('edge', edge.id, additive);
  }

  #onItemKeyDown(e: KeyboardEvent, index: number, activate: (additive: boolean) => void): void {
    if (e.altKey || isHandledOrComposingKey(e)) return;
    if (!this.#hasSource && !this.keyboardConnectSourceId && this.nodesDraggable && !this.readonly && (e.ctrlKey || e.metaKey) && e.key.startsWith('Arrow')) {
      const item = this.model.roving.items[index];
      if (item?.kind === 'node') {
        e.preventDefault();
        this.nudgeNode(item.id, e.key);
        return;
      }
    }
    const selectionKey = e.key === 'Enter' || e.key === ' ';
    if (!selectionKey && shouldIgnoreNavigationKey(e)) return;
    if (this.keyboardConnectSourceId) {
      const rtl = isRtl(this);
      const step = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? 1
        : e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? -1 : 0;
      if (!step && !selectionKey && e.key !== 'Escape') return;
      e.preventDefault();
      if (step) this.cycleKeyboardConnectTarget(step);
      else if (!selectionKey) this.cancelKeyboardConnect();
      else if (!isRepeatedActivationKey(e)) this.commitKeyboardConnect();
      return;
    }
    if (!this.#hasSource && this.connectable && !this.readonly && e.key === 'c' && e.target === e.currentTarget) {
      const item = this.model.roving.items[index];
      if (item?.kind === 'node') {
        e.preventDefault();
        if (isRepeatedActivationKey(e)) return;
        this.startKeyboardConnect(item.id);
        return;
      }
    }
    if (selectionKey) {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.#setActiveItemQuiet(index);
      activate(e.ctrlKey || e.metaKey);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.#clearSelection();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === e.currentTarget) {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.#deleteSelection();
      return;
    }
    if (!NAVIGATION_KEYS.has(e.key)) return;
    const items = this.model.roving.items;
    if (!items.length) return;
    const next = resolveListMove(e, {
      count: items.length,
      current: index,
      orientation: 'both',
      direction: isRtl(this) ? 'rtl' : 'ltr',
      wrap: false,
      clamp: true,
      isAvailable: (i) => items[i]!.disabled !== true,
    });
    e.preventDefault();
    if (next !== null) this.focusActiveItem(next);
  }

  /** Escape inside a node's card content (a slotted or default card's own control) returns focus
   *  to that node's keyboard control, so the roving item is reachable again. */
  #onNodeContentKeyDown(e: KeyboardEvent, nodeId: string): void {
    if (e.key !== 'Escape' || isHandledOrComposingKey(e)) return;
    const wrapper = e.currentTarget as HTMLElement;
    const control = wrapper.querySelector<HTMLElement>(':scope > [part="node-control"]');
    const origin = e.composedPath()[0];
    if (!control || origin === control || origin === wrapper) return;
    if (isFromTopLayerSurface(e, wrapper)) return;
    if (this.model.nodeOf(nodeId)?.disabled) return;
    e.preventDefault();
    control.focus();
  }

  /** Keyboard connect is driven from the source node's focused control, so focus leaving it (to the
   *  viewport, a card's own control or the page) ends the mode. */
  #onViewportFocusOut = (): void => this.cancelKeyboardConnect();

  #setActiveItemQuiet(index: number): void {
    const normalized = this.#normalizedItemIndex(index);
    if (normalized >= 0) this.activeItemIndex = normalized;
  }

  // Node drag / keyboard nudge

  /** Cache endpoints and SVG elements before the first drag move. */
  #buildDragEdgeRefs(nodeId: string): DragEdgeRef[] {
    const refs: DragEdgeRef[] = [];
    this.model.ensure();
    return this.#withFallbackSizes(() => {
      for (const edgeId of this.model.nodeIncidentEdges.get(nodeId) ?? []) {
        const edge = this.model.edgesById.get(edgeId);
        const sourceNode = edge && this.model.nodesById.get(edge.source);
        const targetNode = edge && this.model.nodesById.get(edge.target);
        if (!edge || !sourceNode || !targetNode) continue;
        const group = this.#edgeWrappers.get(edgeId);
        refs.push({
          edge,
          sourceResolved: this.resolvedNode(sourceNode),
          targetResolved: this.resolvedNode(targetNode),
          pathEl: (group?.querySelector('[part="edge"]') as SVGPathElement | null) ?? null,
          labelEl: group?.querySelector('[part="edge-label"]') ?? null,
        });
      }
      return refs;
    });
  }

  #emitNodeMove(nodeId: string, position: FlowPoint, previous: FlowPoint): void {
    this.emit('lr-node-move', Object.freeze({ nodeId, position: Object.freeze(position), previous: Object.freeze(previous) }));
  }

  private nudgeNode(nodeId: string, key: string): void {
    if (this.#hasSource) return;
    const node = this.model.nodeOf(nodeId);
    if (!node || node.disabled) return;
    const current = this.model.nodePosition(node);
    const step = this.#safeGrid || 1;
    const rtlFlip = this.camera.rtlFlip();
    let dx = 0;
    let dy = 0;
    if (key === 'ArrowRight') dx = step * rtlFlip;
    else if (key === 'ArrowLeft') dx = -step * rtlFlip;
    else if (key === 'ArrowDown') dy = step;
    else if (key === 'ArrowUp') dy = -step;
    const position = { x: current.x + dx, y: current.y + dy };
    this.#emitNodeMove(nodeId, position, current);
    const moved = this.model.nodeOf(nodeId);
    if (!moved || this.#hasSource) return;
    const livePosition = moved === node ? position : this.model.nodePosition(moved);
    this.announcer.announce(
      this.localize('flowNodeMoved', undefined, {
        label: this.nodeAccessibleText(moved),
        x: this.formatLocaleNumber(livePosition.x),
        y: this.formatLocaleNumber(livePosition.y),
      }),
    );
    this.requestUpdate();
  }

  // Connect gesture (pointer + keyboard)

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

  private startKeyboardConnect(sourceId: string): void {
    if (this.#hasSource) return;
    const sourceNode = this.model.nodeOf(sourceId);
    if (!sourceNode || sourceNode.disabled) return;
    const targets = this.model.eligibleConnectTargets(sourceId);
    if (targets.length === 0) return;
    this.keyboardConnectSourceId = sourceId;
    this.keyboardConnectTargetIndex = 0;
    this.announceKeyboardConnectTarget();
  }

  private cycleKeyboardConnectTarget(direction: 1 | -1): void {
    if (!this.keyboardConnectSourceId) return;
    const targets = this.model.eligibleConnectTargets(this.keyboardConnectSourceId);
    if (targets.length === 0) return;
    this.keyboardConnectTargetIndex = (this.keyboardConnectTargetIndex + direction + targets.length) % targets.length;
    this.announceKeyboardConnectTarget();
  }

  private announceKeyboardConnectTarget(): void {
    const sourceId = this.keyboardConnectSourceId;
    if (!sourceId) return;
    const source = this.model.nodeOf(sourceId);
    const targets = this.model.eligibleConnectTargets(sourceId);
    const target = targets[this.keyboardConnectTargetIndex];
    if (!source || !target) return;
    this.announcer.announce(
      this.localize('flowConnectTarget', undefined, {
        source: this.nodeAccessibleText(source),
        target: this.nodeAccessibleText(target),
        index: this.formatLocaleNumber(this.keyboardConnectTargetIndex + 1),
        total: this.formatLocaleNumber(targets.length),
      }),
    );
  }

  private commitKeyboardConnect(): void {
    if (this.#hasSource) return;
    const sourceId = this.keyboardConnectSourceId;
    if (!sourceId) return;
    const targets = this.model.eligibleConnectTargets(sourceId);
    const target = targets[this.keyboardConnectTargetIndex];
    this.keyboardConnectSourceId = null;
    if (!target) return;
    const sourceOutputs = this.model.nodeOf(sourceId)?.outputs ?? DEFAULT_FLOW_OUTPUTS;
    const targetInputs = target.inputs ?? DEFAULT_FLOW_INPUTS;
    if (this.#hasSource || !this.connectable || this.readonly) return;
    this.#commitConnection(sourceId, target.id, sourceOutputs[0]?.id ?? 'out', targetInputs[0]?.id ?? 'in');
  }

  /** Emits `lr-connect` and announces it; names read after the event, as listeners may rename nodes. */
  #commitConnection(source: string, target: string, sourceHandle: string, targetHandle: string): void {
    this.emit('lr-connect', Object.freeze({ source, target, sourceHandle, targetHandle }));
    this.model.ensure();
    this.announcer.announce(this.localize('flowConnectCommitted', undefined, {
      source: this.#nodeTextForId(source), target: this.#nodeTextForId(target),
    }));
  }

  private cancelKeyboardConnect(): void {
    if (!this.keyboardConnectSourceId) return;
    this.keyboardConnectSourceId = null;
    this.announcer.announce(this.localize('flowConnectCancelled'));
  }

  // Decoration paint

  /** The decoration recorded for `id` as an own entry only: an id such as `toString` or
   *  `constructor` never reads an inherited `Object.prototype` member as a decoration. */
  #decorationOf(id: string): Readonly<FlowRunDecoration> | undefined {
    const decorations = this.decorations;
    return decorations && Object.hasOwn(decorations, id) ? decorations[id] : undefined;
  }

  #statusTone(status: LyraToolStatus): LyraVariant {
    if (status === 'running') return 'brand';
    if (status === 'success') return 'success';
    if (status === 'error') return 'danger';
    if (status === 'denied') return 'warning';
    return 'neutral';
  }

  // Render

  #renderEdges(
    resolvedById: ReadonlyMap<string, ResolvedFlowNode>,
    edgeIndex: Map<string, number>,
    activeIndex: number,
  ): SVGTemplateResult {
    const authority = this.source.authority(), edges = this.#modelEdges;
    const current = () => authority() && this.#modelEdges === edges;
    const selectedEdges = new Set(this.selectedEdgeIds);
    const ownerWindow = this.ownerDocument?.defaultView;
    const reducedMotion = !ownerWindow || prefersReducedMotion(this);
    const counterMirrorLabels =
      this.orientation === 'horizontal' &&
      this.model.renderedEdges.some((edge) => normalizeLabel(edge.label) !== undefined) &&
      this.effectiveDirection === 'rtl';
    return svg`${repeat(this.model.renderedEdges, edge => edge.id, edge => guard([
      edge, resolvedById.get(edge.source), resolvedById.get(edge.target), edgeIndex,
      selectedEdges.has(edge.id), this.#decorationOf(edge.id), reducedMotion, counterMirrorLabels, this.#renderEpoch,
    ], () => {
      const sourceResolved = resolvedById.get(edge.source);
      if (!sourceResolved) return nothing; // no position to draw from -- dropped entirely
      const targetResolved = resolvedById.get(edge.target);
      const sourcePt = flowHandlePoint(sourceResolved, 'output', edge.sourceHandle ?? 'out', this.orientation);
      if (!targetResolved) {
        const stubPt = { x: sourcePt.x + 14, y: sourcePt.y + 14 };
        return svg`<line
          part="stub"
          aria-hidden="true"
          x1=${sourcePt.x} y1=${sourcePt.y}
          x2=${stubPt.x} y2=${stubPt.y}
        ></line>`;
      }
      const targetPt = flowHandlePoint(targetResolved, 'input', edge.targetHandle ?? 'in', this.orientation);
      const midX = (sourcePt.x + targetPt.x) / 2;
      const midY = (sourcePt.y + targetPt.y) / 2;
      const labelWidth = flowEdgeLabelWidth(midX, midY, sourceResolved, targetResolved);
      const index = edgeIndex.get(edge.id) ?? 0;
      const active = activeIndex === index;
      const selected = selectedEdges.has(edge.id);
      const path = flowEdgePath(sourcePt, targetPt, this.orientation);
      const status = this.#decorationOf(edge.id)?.status;
      const tone = status ? this.#statusTone(status) : edge.tone ?? 'neutral';
      const label = normalizeLabel(edge.label);
      const activate = (e: MouseEvent): void => { if (current()) this.onEdgeActivate(edge, e.ctrlKey || e.metaKey); };

      return svg`<g data-edge-id=${edge.id} ${ref(element => { if (element) this.#edgeWrappers.set(edge.id, element as SVGElement); else this.#edgeWrappers.delete(edge.id); })}>
        <path
          part="edge-hit-area"
          aria-hidden="true"
          tabindex="-1"
          d=${path}
          @click=${activate}
        ></path>
        <path
          part="edge"
          role="button"
          tabindex=${active ? '0' : '-1'}
          aria-label=${this.edgeAccessibleText(edge)}
          aria-pressed=${selected ? 'true' : 'false'}
          d=${path}
          marker-end="url(#${this.#arrowMarkerIds[tone]})"
          data-tone=${tone}
          data-running=${status === 'running' && !reducedMotion ? '' : nothing}
          data-running-static=${status === 'running' && reducedMotion ? '' : nothing}
          @click=${activate}
          @focus=${() => { if (current()) this.onItemFocus(index); }}
          @keydown=${(e: KeyboardEvent) =>
            current() && this.#onItemKeyDown(e, index, (additive) => { if (current()) this.onEdgeActivate(edge, additive); })}
        ></path>
        ${label !== undefined
          ? svg`<g
              aria-hidden="true"
              part="edge-label"
              x=${midX}
              y=${midY}
              transform=${counterMirrorLabels
                ? `translate(${2 * midX} 0) scale(-1 1)`
                : nothing}
            ><foreignObject x=${midX - labelWidth / 2} transform="translate(0 ${midY})" y="-1em" width=${labelWidth} height="1.25em">${html`<div class="edge-caption" title=${label}>${label}</div>`}</foreignObject></g>`
          : ''}
      </g>`;
    }))}`;
  }

  #renderNodes(
    resolvedById: ReadonlyMap<string, ResolvedFlowNode>,
    nodeIndex: Map<string, number>,
    activeIndex: number,
  ): TemplateResult {
    const authority = this.source.authority(), nodes = this.#modelNodes;
    const current = () => authority() && this.#modelNodes === nodes;
    const selectedNodes = new Set(this.selectedNodeIds);
    const connectTargetId = this.#renderedConnectTargetId;
    const ownerRegistry = this.ownerDocument?.defaultView?.customElements;
    // An adopted canvas cannot share constructed sheets across realms. Use native markup
    // when the new document lacks the node definition, and the canonical tag for SSR.
    const canRenderFlowNode = !ownerRegistry || !!ownerRegistry.get(tag('flow-node'));
    return html`${repeat(
      this.model.renderedNodes,
      (node) => node.id,
      (node) => {
        const nodeId = node.id;
        const resolved = resolvedById.get(node.id)!;
        const index = nodeIndex.get(node.id) ?? 0;
        const active = activeIndex === index;
        const selected = selectedNodes.has(node.id);
        const heading = this.#nodeHeading(node);
        const decoration = this.#decorationOf(node.id);
        // Keep the ref stable so presentation changes do not detach the wrapper's observer.
        return guard([node, resolved, index, selected, decoration, this.orientation, connectTargetId === node.id, this.#renderEpoch], () => html`<div
          part="node"
          data-node-id=${node.id}
          ${guard([nodeId], () => ref(element => this.#bindNodeWrapper(nodeId, element)))}
          data-type=${node.type ?? nothing}
          data-connect-target=${node.id === connectTargetId ? '' : nothing}
          data-selected=${selected ? '' : nothing}
          role="group"
          aria-label=${this.nodeAccessibleText(node)}
          aria-disabled=${node.disabled ? 'true' : nothing}
          style=${styleMap({ transform: `translate(${resolved.x}px,${resolved.y}px)` })}
          @click=${(e: MouseEvent) => { if (current()) this.#onNodeClick(e, node); }}
          @pointerdown=${(e: PointerEvent) => { if (current()) this.editing.onNodePointerDown(e, node); }}
          @keydown=${(e: KeyboardEvent) => { if (current()) this.#onNodeContentKeyDown(e, node.id); }}
        >
          <button
            part="node-control"
            class="sr-only"
            type="button"
            ?disabled=${node.disabled === true}
            tabindex=${active ? '0' : '-1'}
            aria-label=${this.nodeAccessibleText(node)}
            aria-pressed=${selected ? 'true' : 'false'}
            @click=${(e: MouseEvent) => {
              e.stopPropagation();
              if (current()) this.#onNodeActivate(node, e.ctrlKey || e.metaKey);
            }}
            @focus=${() => { if (current()) this.onItemFocus(index); }}
            @keydown=${(e: KeyboardEvent) =>
              current() && this.#onItemKeyDown(e, index, (additive) => { if (current()) this.#onNodeActivate(node, additive); })}
          ></button>
          <slot name=${`node-${node.id}`}>
            ${renderFlowNodeCard({ node, heading, orientation: this.orientation, selected, decoration, strings: this.strings, canRenderFlowNode })}
          </slot>
        </div>`);
      },
    )}`;
  }

  #focusedNodeId(): string | undefined {
    for (let element = deepActiveElementIn(this.ownerDocument); element && element !== this; element = composedParentElement(element)) {
      const id = element.getAttribute('data-node-id');
      if (id && this.nodeWrappers.get(id) === element) return id;
      if (element.parentNode === this) return element.getAttribute('node-id') ?? undefined;
    }
    return undefined;
  }

  override render(): TemplateResult {
    return this.#withFallbackSizes(() => {
    const isEmpty = this.#modelNodes.length === 0;
    const { nodeIndex, edgeIndex } = this.model.roving;
    const activeIndex = this.#normalizedItemIndex();
    const resolvedById = this.renderResolved ??= new Map(this.#modelNodes.map((n) => [n.id, this.resolvedNode(n)]));
    this.#renderedConnectTargetId = this.keyboardConnectSourceId
      ? this.model.eligibleConnectTargets(this.keyboardConnectSourceId)[this.keyboardConnectTargetIndex]?.id
      : undefined;
    this.model.selectRenderedGeometry(resolvedById, this.camera, this.viewportRevision, this.model.roving.items[activeIndex]);
    const fallbackEdges = this.model.fallbackEdges;
    const inputLimit = this.#nodesInputTruncated || this.#edgesInputTruncated;
    return html`<div part="base" class=${this.#hasSource ? 'source-mode' : ''} role="region" aria-label=${normalizeLabel(this.accessibleLabel) ?? this.localize('flowCanvasLabel')}>
      <div
        part="viewport"
        ?data-empty=${isEmpty}
        role="group"
        tabindex="0"
        aria-label=${normalizeLabel(this.accessibleLabel) ??
        this.localize('flowCanvasSummary', undefined, {
          nodeCount: this.formatLocaleNumber(this.#modelNodes.length),
          edgeCount: this.formatLocaleNumber(this.#modelEdges.length),
        })}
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
            ${this.#renderEdges(resolvedById, edgeIndex, activeIndex)}
            ${this.connecting ? svg`<path part="connection-line" d=""></path>` : ''}
          </svg>
          ${isEmpty ? nothing : this.#renderNodes(resolvedById, nodeIndex, activeIndex)}
        </div>
        ${isEmpty && !this.#hasSource
          ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
          : nothing}
      </div>
      ${this.#hasSource ? this.source.renderNavigator() : nothing}
      ${this.#hasSource ? this.source.renderSceneStatus() : nothing}
      ${!this.#hasSource && (inputLimit || this.layoutTruncated)
        ? html`<div class="limits">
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
