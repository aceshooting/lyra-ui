export type {} from '../graph/graph.class.js';
export type {} from '../graph-legend/graph-legend.class.js';
export type {} from '../../overlays/overlay/popover.class.js';
export type {} from '../../forms/input/input.class.js';
export type {} from '../../forms/button/button.class.js';
import { AfterRender } from '../../../internal/after-render.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPreloadGate, preloadLazyChildren } from '../../../internal/preload-lazy-children.js';
import { renderMissingNotice } from '../../../internal/missing-notice.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isRovingTargetAvailable, resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { ENGINE_3D_PREFERENCE, type Engine3dPreference, type Engine3dFallbackDetail } from '../../../internal/engine-3d.js';
import { ref } from 'lit/directives/ref.js';
import type { GraphSource } from '../graph/graph.class.js';
import type { LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from '../graph/graph.class.js';
export type KnowledgeGraphExplorerSource = GraphSource;
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { collectionSupport, observeOwnedCollectionWrites, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { tag } from '../../../internal/prefix.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isDefinedForRoot, missingInScope, registerForRoot } from '../../../internal/definition-registry.js';
import { finiteRange } from '../../../internal/numbers.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { styles } from './knowledge-graph-explorer.styles.js';
import { retrievalSemanticLabel, retrievalSemanticRole } from '../retrieval-semantic-owner.js';
import type {
  LyraGraphCamera,
  LyraGraphView,
  LyraGraphCommunity,
  LyraGraphFit,
  LyraGraphNodeLabelsMode,
  LyraGraphRenderer,
  LyraGraph,
  LyraGraphEdge,
  LyraGraphNode,
} from '../graph/graph.class.js';
import {
  graphLengthConverter,
  graphLinkIdentity,
  normalizeGraphModel,
} from '../../../internal/graph-model.js';
import {
  focusGraphSourceComposition,
  resolveGraphSourceComposition,
  setGraphSourceComposition,
} from '../../../internal/graph-source-composition.js';
import { canonicalIdentityList, isNonBlankIdentity } from '../retrieval-identity.js';
import type { LyraPathElement } from '../path-strip/path-strip.class.js';
export type { LyraPathElement } from '../path-strip/path-strip.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { blankNumberConverter, literalSetConverter, optionalLiteralSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  KnowledgeGraphIndex,
  type KnowledgeGraphHighlight,
  type KnowledgeGraphModelSnapshot,
  type LyraKnowledgeGraphEntityDetails,
} from './knowledge-graph-index.js';
import {
  KnowledgeGraphSourceController,
  type KnowledgeGraphSourceSnapshot,
} from './knowledge-graph-source-controller.js';
import { KnowledgeGraphDetailController } from './knowledge-graph-detail-controller.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { missingNoticeStyles } from '../../../internal/missing-notice.js';
import { KnowledgeGraphOptionalChildren } from './knowledge-graph-optional-children.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphDataListLimit, LYRA_DEFAULT_graphEdgeLimit, LYRA_DEFAULT_graphExplorerAllTypesHidden, LYRA_DEFAULT_graphExplorerClearTypes, LYRA_DEFAULT_graphExplorerFindPath, LYRA_DEFAULT_graphExplorerLabel, LYRA_DEFAULT_graphExplorerPin, LYRA_DEFAULT_graphExplorerPinned, LYRA_DEFAULT_graphExplorerPinnedHeading, LYRA_DEFAULT_graphExplorerSearchLimit, LYRA_DEFAULT_graphExplorerSearchPlaceholder, LYRA_DEFAULT_graphExplorerSearchResultsLabel, LYRA_DEFAULT_graphExplorerUnpin, LYRA_DEFAULT_graphExplorerUnpinned, LYRA_DEFAULT_graphNodeLimit } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_loading, LYRA_DEFAULT_statusError, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { KnowledgeGraphHighlight, LyraKnowledgeGraphEntityDetails } from './knowledge-graph-index.js';

/** Search results rendered at once; the match count still covers every match. */
const SEARCH_RESULT_LIMIT = 50;

/** Closed sets forwarded to the composed graph: a removed or unsupported value reads as the default. */
const EXPLORER_RENDERER = literalSetConverter<LyraGraphRenderer>(['svg', 'canvas'], 'svg');
const EXPLORER_VIEW = literalSetConverter<LyraGraphView>(['2d', '3d', 'list'], '2d');
const EXPLORER_FIT = literalSetConverter<LyraGraphFit>(['none', 'container'], 'none');
const EXPLORER_HIGHLIGHT = literalSetConverter<KnowledgeGraphHighlight>(['selection', 'hover', 'none'], 'selection');
const EXPLORER_NODE_LABELS = optionalLiteralSetConverter<LyraGraphNodeLabelsMode>(['always', 'zoom', 'none']);

/** Stops an event that a composed child dispatched on itself; slotted consumer content keeps bubbling. */
const stopOwnedEvent = (event: Event): void => {
  if (event.composedPath()[0] === event.currentTarget) event.stopPropagation();
};

export interface LyraKnowledgeGraphExplorerEventMap {
  /** A user selection is about to change `selectedNodeId`. Cancelable. */
  'lr-selection-change-request': CustomEvent<
    LyraEventDetailSnapshot<{ selectedNodeId: string | null; previousSelectedNodeId: string | null }>
  >;
  /** The explorer changed its self-managed selection. */
  'lr-selection-change': CustomEvent<
    LyraEventDetailSnapshot<{
      selectedNodeId: string | null;
      selectedNodeIds: string[];
      selectedEdgeIds: string[];
    }>
  >;
  /** The user asked to find a path between the two currently pinned nodes. */
  'lr-path-request': CustomEvent<{
    sourceNodeId: string;
    targetNodeId: string;
  }>;
  /** A pin toggle is about to change `pinnedNodeIds`. Cancelable. */
  'lr-pin-change-request': CustomEvent<
    LyraEventDetailSnapshot<{ pinnedNodeIds: string[]; previousPinnedNodeIds: string[] }>
  >;
  /** A node's pinned state changed by user interaction. */
  'lr-pin-change': CustomEvent<LyraEventDetailSnapshot<{ pinnedNodeIds: string[] }>>;
  /** The user typed in the toolbar's search box. */
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  /** Proposed hidden types, with the current ones as `previousHiddenTypes`. Cancelable. */
  'lr-hidden-types-change-request': CustomEvent<
    LyraEventDetailSnapshot<{ hiddenTypes: string[]; previousHiddenTypes: string[] }>
  >;
  /** A node type's visibility changed via the composed legend. */
  'lr-hidden-types-change': CustomEvent<LyraEventDetailSnapshot<{ hiddenTypes: string[] }>>;
  'lr-node-activate': CustomEvent<{ nodeId: string; x: number; y: number; z?: number }>;
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
  'lr-node-render-error': CustomEvent<LyraGraphNodeRenderErrorDetail>;
  'lr-camera-change': CustomEvent<{ camera: LyraGraphCamera }>;
  'lr-graph-view-change': CustomEvent<{ view: LyraGraphView }>;
  'lr-edge-activate': CustomEvent<{ sourceNodeId: string; targetNodeId: string; edgeId?: string }>;
  'lr-node-expand': CustomEvent<{ nodeId: string }>;
  /** These five bubble unchanged from the composed `lr-graph`. */
  'lr-node-enter': CustomEvent<{ nodeId: string }>;
  'lr-node-leave': CustomEvent<{ nodeId: string }>;
  'lr-edge-enter': CustomEvent<{ sourceNodeId: string; targetNodeId: string; edgeId?: string }>;
  'lr-edge-leave': CustomEvent<{ sourceNodeId: string; targetNodeId: string; edgeId?: string }>;
  'lr-viewport-change': CustomEvent<{ zoom: number; x: number; y: number }>;
  /** Bubbles unchanged from the composed `lr-graph`. */
  'lr-community-activate': CustomEvent<{ communityId: string }>;
  'lr-relation-activate': CustomEvent<{
    relation: string;
    sourceNodeId?: string;
    targetNodeId?: string;
    occurrenceIndex: number;
  }>;
}

/**
 * `<lr-knowledge-graph-explorer>` — an orchestration-level surface for exploring a knowledge
 * graph: the `lr-graph` canvas plus entity search, type filters, neighborhood expansion, pinned
 * nodes, path finding between pins, node selection, and a details overlay. Composes existing
 * primitives rather than re-implementing graph rendering: `lr-graph` (canvas/pan-zoom/selection),
 * `lr-graph-legend` (type filters), `lr-entity-card` (the details popover's default content),
 * `lr-neighbor-list` (the selected entity's relationships), `lr-path-strip` (a found path), and
 * `lr-popover.showAt()` (the details overlay itself).
 *
 * `view="3d"` forwards true spatial positions and camera controls; `view="list"` provides the
 * visible accessible fallback. Neither requires d3. The default remains `view="2d"`. In 3D,
 * details use `getNodeScreenPosition()` and follow `lr-camera-change`, including search-driven
 * selection.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-knowledge-graph-explorer
 * @slot details - Overrides the details popover's default content.
 * @slot detail-body - Additive content appended inside the default `lr-entity-card`'s body.
 * @slot detail-actions - Additive content appended into the default `lr-entity-card`'s `actions` slot.
 * @event lr-selection-change-request - Cancelable user selection proposal.
 * @event lr-selection-change - The explorer changed its self-managed selection.
 * @event lr-path-request - `detail: { sourceNodeId, targetNodeId }`.
 * @event lr-pin-change-request - Cancelable pin toggle proposal.
 * @event lr-pin-change - `detail: { pinnedNodeIds }`.
 * @event lr-search-change - The user typed in the toolbar's search box, or opened an entity that the search left out.
 * @event lr-hidden-types-change-request - Cancelable proposal to show or hide node types, from the legend, the button that shows all types or an entity that the filter left out.
 * @event lr-hidden-types-change - The user changed which node types are hidden.
 * @event lr-node-activate - Bubbles unchanged with `{ nodeId, x, y, z? }`.
 * @event lr-engine-fallback - Bubbles unchanged from the composed graph.
 * @event lr-node-render-error - Bubbles unchanged from the composed graph.
 * @event lr-camera-change - Bubbles unchanged from the composed graph.
 * @event lr-graph-view-change - Bubbles from the graph toolbar with `{ view }`.
 * @event lr-edge-activate - Bubbles unchanged from the composed graph.
 * @event lr-node-expand - Bubbles through from `lr-graph` and/or `lr-neighbor-list`.
 * @event lr-node-enter - Bubbles unchanged from the composed graph. `detail: { nodeId }`.
 * @event lr-node-leave - Bubbles unchanged from the composed graph. `detail: { nodeId }`.
 * @event lr-edge-enter - Bubbles unchanged from the composed graph. `detail: { sourceNodeId, targetNodeId, edgeId? }`.
 * @event lr-edge-leave - Bubbles unchanged from the composed graph. `detail: { sourceNodeId, targetNodeId, edgeId? }`.
 * @event lr-viewport-change - Bubbles unchanged from the composed graph. `detail: { zoom, x, y }`.
 * @event lr-community-activate - Bubbles unchanged from the composed `lr-graph`.
 * @event lr-relation-activate - Bubbles unchanged from the composed `lr-path-strip`.
 * @cssprop [--lr-knowledge-graph-explorer-source-action-hover-bg=var(--lr-color-brand-quiet)] - Background of the hovered control.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-bg=transparent] - Surface background of `[part="toolbar"]`.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-border=0] - Border shorthand of `[part="toolbar"]`.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-border-block-end=var(--lr-knowledge-graph-explorer-toolbar-border, 0)] - Block-end border of `[part="toolbar"]`.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-padding=0] - Padding shorthand of `[part="toolbar"]`.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-radius=0] - Corner radius of `[part="toolbar"]`.
 * @cssprop [--lr-knowledge-graph-explorer-toolbar-gap=var(--lr-space-s)] - Gap between toolbar items.
 * @cssprop --lr-knowledge-graph-explorer-search-bg - Fill color forwarded to the toolbar search `<lr-input>` (`--lr-input-fill`).
 * @cssprop --lr-knowledge-graph-explorer-search-border-color - Resting border color forwarded to the toolbar search `<lr-input>` (`--lr-input-border-color`).
 * @cssprop --lr-knowledge-graph-explorer-search-padding-inline - Inline padding forwarded to the toolbar search `<lr-input>` (`--lr-input-padding-inline`).
 * @cssprop --lr-knowledge-graph-explorer-search-padding-block - Block padding forwarded to the toolbar search `<lr-input>` (`--lr-input-padding-block`).
 * @cssprop --lr-knowledge-graph-explorer-search-radius - Corner radius forwarded to the toolbar search `<lr-input>` (`--lr-input-radius`).
 * @cssprop [--lr-graph-edge-color=var(--lr-color-border)] - Edge stroke color inherited by the composed `lr-graph`.
 * @csspart base - The root wrapper.
 * @csspart toolbar - The row wrapping the search input and the type-filter legend.
 * @csspart search - The toolbar's search `lr-input`.
 * @csspart legend - The composed `lr-graph-legend`. Absent while `withoutLegend` is set.
 * @csspart search-results - The search-match list, only rendered while `query` is non-empty.
 * @csspart search-result - One search-match row (`role="listitem"`, wrapping a `<button>`).
 * @csspart search-empty - The "no matches" message.
 * @csspart input-limit - Localized retained/source counts for nodes and links omitted at assignment.
 * @csspart details-limit - Localized shown/total notice when `entityDetails` is truncated.
 * @csspart search-limit - Localized shown/total notice when search matches exceed the 50-row list.
 * @csspart pinned - The pinned-nodes row, only rendered while `pinnedNodeIds` is non-empty.
 * @csspart pinned-heading - The pinned-nodes row's leading label.
 * @csspart path - The composed `lr-path-strip`, or its loading/error status, while `path` is non-empty.
 * @csspart load-error - Message that the details cannot open, or that another inner element is missing, because its code could not load.
 * @csspart source-status - Source filter error or all-types-hidden status.
 * @csspart source-clear - Restores unfiltered source navigation.
 * @csspart detail-neighbors - The details neighborhood, source-bound only while details are open.
 * @csspart graph - The composed `lr-graph`.
 * @csspart detail-popover - The composed `lr-popover` hosting the details overlay.
 * @csspart detail-card - The default-content `lr-entity-card`, or a localized message when its code cannot load.
 * @cssprop [--lr-canvas-reserved-height=var(--lr-size-24rem)] - Default block size of both this
 *   host and the composed `lr-graph`, shared with the pre-upgrade reservation stylesheet.
 * @status stable
 * @since 4.1.0
 */
export class LyraKnowledgeGraphExplorer extends LyraElement<LyraKnowledgeGraphExplorerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    graphDataListLimit: LYRA_DEFAULT_graphDataListLimit,
    graphEdgeLimit: LYRA_DEFAULT_graphEdgeLimit,
    graphExplorerAllTypesHidden: LYRA_DEFAULT_graphExplorerAllTypesHidden,
    graphExplorerClearTypes: LYRA_DEFAULT_graphExplorerClearTypes,
    graphExplorerFindPath: LYRA_DEFAULT_graphExplorerFindPath,
    graphExplorerLabel: LYRA_DEFAULT_graphExplorerLabel,
    graphExplorerPin: LYRA_DEFAULT_graphExplorerPin,
    graphExplorerPinned: LYRA_DEFAULT_graphExplorerPinned,
    graphExplorerPinnedHeading: LYRA_DEFAULT_graphExplorerPinnedHeading,
    graphExplorerSearchLimit: LYRA_DEFAULT_graphExplorerSearchLimit,
    graphExplorerSearchPlaceholder: LYRA_DEFAULT_graphExplorerSearchPlaceholder,
    graphExplorerSearchResultsLabel: LYRA_DEFAULT_graphExplorerSearchResultsLabel,
    graphExplorerUnpin: LYRA_DEFAULT_graphExplorerUnpin,
    graphExplorerUnpinned: LYRA_DEFAULT_graphExplorerUnpinned,
    graphNodeLimit: LYRA_DEFAULT_graphNodeLimit,
    loading: LYRA_DEFAULT_loading,
    statusError: LYRA_DEFAULT_statusError,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'nodes',
    'edges',
    'nodeTypes',
    'communities',
    'entityDetails',
    'pinnedNodeIds',
    'path',
    'hiddenTypes',
  ]);

  static override styles = [LyraElement.styles, styles, srOnly, missingNoticeStyles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-change-request',
    'lr-selection-change',
    'lr-pin-change-request',
    'lr-pin-change',
    'lr-hidden-types-change-request',
    'lr-hidden-types-change',
  ]);

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly index = new KnowledgeGraphIndex({ normalizeGraphModel, graphLinkIdentity });
  /** The details popover: without its code a selected node opens nothing, so the explorer says so. */
  private readonly popoverPart = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  /** A load of the popover's code. A selection starts it while the graph still moves to the node. Its
   *  failure matters only for the activation that wants to open the details, and goes with it. */
  private popoverRequest?: { readonly id: string | null; activation?: number | undefined; work?: Promise<boolean> | undefined };
  private requestPopover(activation?: number): Promise<boolean> | undefined {
    const request: NonNullable<typeof this.popoverRequest> = { id: this.selectedNodeId, activation };
    this.popoverRequest = request;
    request.work = this.popoverPart.children('knowledge-graph-explorer-popover', this.renderRoot, 'children', activation !== undefined,
      () => this.selectedNodeId !== null && request.activation === this.detailController.activationGeneration);
    return request.work;
  }

  /** The user activates `id`. For the selected node no selection starts a load, and an earlier one may
   *  have failed long ago, so this attempt makes its own request. */
  private startAttempt(id: string): void {
    if (id === this.selectedNodeId) this.popoverRequest = undefined;
  }

  private readonly detailController = new KnowledgeGraphDetailController(this, {
    graphEl: () => this.graphEl,
    popoverEl: () => this.popoverEl,
    ensurePopover: () => {
      const early = this.popoverRequest, activation = this.detailController.activationGeneration;
      if (!early?.work || early.id !== this.selectedNodeId || early.activation !== undefined) return this.requestPopover(activation);
      early.activation = activation;
      // The early load can have failed already, and only an update asks again whether that matters.
      return early.work.then((loaded) => { this.requestUpdate('lazyPartFailures', null); return loaded; });
    },
    ensureDetailChildren: () => this.preloadDetailChildren(),
    startAttempt: (id) => { this.startAttempt(id); },
    isVisibleNode: (id) => this.index.isVisibleNode(id, this.hiddenTypes),
    canActivateNode: (id) => this.index.canActivateNode(id, this.hasUpdated, this.#indexInputs()),
    entityLabel: (id) => this.index.entityFor(id, this.#indexInputs())?.label || '',
    setInternalSelectedNodeId: (value, request) => this.setInternalSelectedNodeId(value, request),
    activateSourceEntity: (id) => this.sourceController.activateSourceEntity(id),
    closeSourceDetails: (closePopover) => this.sourceController.closeSourceDetails(closePopover),
    clearSourceDetailsOpen: () => { this.sourceController.sourceDetailsOpen = false; },
    clearSourceInspect: () => this.sourceController.clearInspect(),
    activateEntity: (id) => this.activateEntity(id),
    activatePresetWhenGraphReady: (id, graph, generation) => this.activatePresetWhenGraphReady(id, graph, generation),
  });
  private readonly sourceController = new KnowledgeGraphSourceController(this, this.index, {
    queryText: () => this.queryText,
    activationGeneration: () => this.detailController.activationGeneration,
    invalidateActivation: () => this.detailController.invalidateActivation(),
    clearInternalSelectionAssignment: () => { this.detailController.internalSelectionAssignment = undefined; },
    setInternalSelectedNodeId: (value) => { this.setInternalSelectedNodeId(value); },
    requestSelectedNodeId: (value) => this.requestSelectedNodeId(value),
    watchSelection: () => this.watchWrites(this.selectionGuard),
    watchTypeFilter: () => this.watchTypeFilter(),
    requestHiddenTypes: (hiddenTypes) => this.requestHiddenTypes(hiddenTypes),
    emitHiddenTypes: () => this.emitHiddenTypes(),
    openDetailAt: (id, rect, onOpened, place) => this.openDetailAt(id, rect, onOpened, place),
    closePopoverSilently: () => this.detailController.closePopoverSilently(),
    popoverOpen: () => Boolean(this.popoverEl?.open),
    emitSearchChange: (detail) => this.emit('lr-search-change', detail),
    bindSourceChild: (element) => this.bindSourceChild(element),
    sourceAccepted: (snapshot) => this.sourceAccepted(snapshot),
    composition: {
      set: setGraphSourceComposition,
      resolve: resolveGraphSourceComposition,
      focus: focusGraphSourceComposition,
    },
  });
  private readonly optionalChildren = new KnowledgeGraphOptionalChildren(this, {
    loadPath: () => this.loadOptionalPath(),
    loadDetails: () => this.loadOptionalDetails(),
    localize: (key, fallback, values) => this.localize(key as keyof LyraLocaleStrings, fallback, values),
    announcePolite: (message) => this.announcements.announcePolite(message),
  });

  private _graphSource?: KnowledgeGraphExplorerSource;
  /** Full graph provider, passed unchanged to the child graph. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get graphSource(): KnowledgeGraphExplorerSource | undefined { return this._graphSource; }
  set graphSource(value: KnowledgeGraphExplorerSource | undefined) {
    const previous = this._graphSource;
    this._graphSource = value;
    this.requestUpdate('graphSource', previous);
  }

  private _sourcePageNumber = 1;
  /** Page, from 1, of the sole child-owned global record navigator. */
  @property({ converter: blankNumberConverter(1), attribute: 'source-page-number', noAccessor: true })
  get sourcePageNumber(): number { return this._sourcePageNumber; }
  set sourcePageNumber(value: number) {
    const old = this._sourcePageNumber;
    this._sourcePageNumber = value;
    const size = normalizeSourcePageSize(this.sourcePageSize);
    const page = normalizeSourcePageNumber(value, size);
    const child = this.sourceChild;
    if (child && child.sourcePageNumber !== page) child.sourcePageNumber = page;
    this.requestUpdate('sourcePageNumber', old);
  }

  private _sourcePageSize = 100;
  /** Records per page, default 100 and normalized 1–500 by the child. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size', noAccessor: true })
  get sourcePageSize(): number { return this._sourcePageSize; }
  set sourcePageSize(value: number) {
    const old = this._sourcePageSize;
    this._sourcePageSize = value;
    if (!Object.is(old, value)) this.sourcePageNumber = 1;
    const size = normalizeSourcePageSize(value);
    const child = this.sourceChild;
    if (child && child.sourcePageSize !== size) child.sourcePageSize = size;
    this.requestUpdate('sourcePageSize', old);
  }

  /** Exact active filtered node/edge total, distinct from full-source graph totals. */
  get sourceTotal(): number | null { return this.sourceController.sourceTotal; }

  private get sourceChild(): LyraGraph | undefined { return this.sourceController.sourceChild; }

  /** Reveals and focuses a global node or edge without activation. Clears toolbar filters. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.sourceController.revealSourceKey(key);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    this.sourceController?.onRequestUpdate(args[0]);
    super.requestUpdate(...args);
  }

  /** Nodes forwarded to the composed graph and search experience. */
  @property({ attribute: false }) nodes: readonly LyraGraphNode[] = [];
  /** Edges forwarded to the composed graph and path interactions. */
  @property({ attribute: false }) edges: readonly LyraGraphEdge[] = [];
  /** Labels, colors, and shapes for the graph's node-type vocabulary. */
  @property({ attribute: false }) nodeTypes: readonly LyraNodeTypeStyle[] = [];
  /** Community hull definitions forwarded to the graph. */
  @property({ attribute: false }) communities: readonly LyraGraphCommunity[] = [];
  /** Extra dossier fields, keyed by node id. */
  @property({ attribute: false }) entityDetails: Readonly<
    Record<string, Readonly<LyraKnowledgeGraphEntityDetails>>
  > = {};

  /** Currently-pinned node ids. Exactly two pinned nodes reveals the "Find path" action.
   * @default [] */
  @property({ attribute: false })
  get pinnedNodeIds(): readonly string[] { return this._pinnedNodeIds; }
  set pinnedNodeIds(value: readonly string[]) {
    markVetoGuardWrite(this.pinGuard);
    this._pinnedNodeIds = value;
  }
  private _pinnedNodeIds: readonly string[] = [];
  private readonly pinGuard = new VetoWriteGuard();
  private readonly selectionGuard = new VetoWriteGuard();
  private readonly hiddenTypesGuard = new VetoWriteGuard();

  constructor() {
    super();
    observeOwnedCollectionWrites(this, 'pinnedNodeIds', () => markVetoGuardWrite(this.pinGuard));
    observeOwnedCollectionWrites(this, 'hiddenTypes', () => markVetoGuardWrite(this.hiddenTypesGuard));
  }

  /** Host-supplied path-finding result, rendered via `lr-path-strip`. */
  @property({ attribute: false }) path: readonly LyraPathElement[] = [];
  /** Currently-hidden `LyraGraphNode.type` values. */
  @property({ attribute: false }) hiddenTypes: readonly string[] = [];

  /** The currently-selected node id, driving both the details popover and `lr-graph`'s
   *  `selectedNodeIds` visual state.
   * @default null */
  @property({ attribute: 'selected-node-id' })
  get selectedNodeId(): string | null { return this._selectedNodeId; }
  set selectedNodeId(value: string | null) {
    markVetoGuardWrite(this.selectionGuard);
    this._selectedNodeId = value;
  }
  private _selectedNodeId: string | null = null;

  /** Forwarded to `lr-graph.renderer`.
   * @default 'svg' */
  @property({ converter: EXPLORER_RENDERER })
  get renderer(): LyraGraphRenderer { return this._renderer; }
  set renderer(value: LyraGraphRenderer) {
    const old = this._renderer;
    this._renderer = EXPLORER_RENDERER.normalize(value);
    this.requestUpdate('renderer', old);
  }
  private _renderer: LyraGraphRenderer = 'svg';

  /** Forwarded to `lr-graph.view`.
   * @default '2d' */
  @property({ converter: EXPLORER_VIEW })
  get view(): LyraGraphView { return this._view; }
  set view(value: LyraGraphView) {
    const old = this._view;
    this._view = EXPLORER_VIEW.normalize(value);
    this.requestUpdate('view', old);
  }
  private _view: LyraGraphView = '2d';

  private _engine: Engine3dPreference = 'builtin';
  /** Optional 3D graph renderer preference, forwarded to the composed graph. */
  @property({ converter: ENGINE_3D_PREFERENCE })
  get engine(): Engine3dPreference { return this._engine; }
  set engine(value: Engine3dPreference) {
    const old = this._engine;
    this._engine = ENGINE_3D_PREFERENCE.normalize(value);
    this.requestUpdate('engine', old);
  }

  /** Application-owned custom node meshes forwarded to `lr-graph.nodeRenderer`. */
  @property({ attribute: false }) nodeRenderer: LyraGraphNodeRenderer | null | undefined = undefined;
  /** Static soft halo forwarded to `lr-graph.glow`, available only in the WebGL 3D view. */
  @property({ type: Boolean, reflect: true }) glow = false;
  /** Optional orbit-camera input forwarded to `lr-graph.camera`. */
  @property({ attribute: false }) camera?: LyraGraphCamera;

  /** Forwarded to `lr-graph.nodeLabels`. */
  @property({ attribute: 'node-labels', converter: EXPLORER_NODE_LABELS })
  get nodeLabels(): LyraGraphNodeLabelsMode | undefined { return this._nodeLabels; }
  set nodeLabels(value: LyraGraphNodeLabelsMode | undefined) {
    const old = this._nodeLabels;
    this._nodeLabels = EXPLORER_NODE_LABELS.normalize(value);
    this.requestUpdate('nodeLabels', old);
  }
  private _nodeLabels?: LyraGraphNodeLabelsMode;

  /** Forwarded to `lr-graph.fitTo`.
   * @default 'none' */
  @property({ attribute: 'fit-to', converter: EXPLORER_FIT })
  get fitTo(): LyraGraphFit { return this._fitTo; }
  set fitTo(value: LyraGraphFit) {
    const old = this._fitTo;
    this._fitTo = EXPLORER_FIT.normalize(value);
    this.requestUpdate('fitTo', old);
  }
  private _fitTo: LyraGraphFit = 'none';

  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, toolbar/result/pinned/path rows keep their own height,
   * and `[part="graph"]` flexes into the remaining space with `min-block-size: 0` so the graph
   * fills the container without `::part()` overrides. Needs a definite parent height.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Omits the built-in type-filter legend (`lr-graph-legend`) from the toolbar. Programmatic `hiddenTypes`, search, graph styling and details stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  /** Requested width of the composed graph viewport. */
  @property({ converter: graphLengthConverter(800) }) width: number | string = 800;
  /** Requested height of the composed graph viewport. */
  @property({ converter: graphLengthConverter(600) }) height: number | string = 600;
  /** Fallback name for the root group; defaults to localized `graphExplorerLabel`. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** What drives dimming on top of search-match dimming.
   * @default 'selection' */
  @property({ converter: EXPLORER_HIGHLIGHT })
  get highlight(): KnowledgeGraphHighlight { return this._highlight; }
  set highlight(value: KnowledgeGraphHighlight) {
    const old = this._highlight;
    this._highlight = EXPLORER_HIGHLIGHT.normalize(value);
    this.requestUpdate('highlight', old);
  }
  private _highlight: KnowledgeGraphHighlight = 'selection';

  /** The search filter applied to the visible node set. */
  @property({ converter: declaredDefaultConverter('') }) query = '';

  private get queryText(): string { return typeof this.query === 'string' ? this.query : ''; }
  private get pathElements(): readonly LyraPathElement[] { return isRuntimeArray(this.path) ? this.path : []; }

  @state() private pinLiveText = '';
  @state() private hoveredNodeId: string | null = null;
  @state() private activeResult = 0;

  @query('[part="graph"]') private graphEl?: LyraGraph;
  @query('[part="detail-popover"]') private popoverEl?: LyraPopover;
  #detachReleaseTimer?: ReturnType<typeof globalThis.setTimeout>;
  #detachedReleased = false;

  #indexInputs() {
    return {
      sourceMode: this.graphSource !== undefined,
      nodes: this.nodes,
      edges: this.edges,
      nodeTypes: this.nodeTypes,
      communities: this.communities,
      hiddenTypes: this.hiddenTypes,
      entityDetails: this.entityDetails,
      sourceEntity: this.sourceController.sourceEntity,
    };
  }

  private get graphModel(): KnowledgeGraphModelSnapshot {
    return this.index.graphModel(this.#indexInputs());
  }

  protected isVisibleGraphNode(node: LyraGraphNode): boolean {
    return !node.type || !this.index.hiddenTypeSet(this.hiddenTypes).has(node.type);
  }

  protected get activationGeneration(): number { return this.detailController.activationGeneration; }
  protected set activationGeneration(value: number) { this.detailController.activationGeneration = value; }
  protected activateEntity(id: string): Promise<void> { return this.detailController.activateEntity(id); }
  protected openDetailAt(
    id: string,
    rect: { x: number; y: number; width?: number; height?: number },
    onOpened?: () => void,
    place?: () => { x: number; y: number; width?: number; height?: number } | undefined,
  ): void {
    this.detailController.openDetailAt(id, rect, onOpened, place);
  }
  protected resolveDirectClickAnchor(event: MouseEvent): { x: number; y: number; width: number; height: number } {
    return this.detailController.resolveDirectClickAnchor(event);
  }
  protected activatePresetWhenGraphReady(id: string, graph: LyraGraph, generation: number): Promise<void> {
    return this.detailController.activatePresetWhenGraphReady(id, graph, generation);
  }
  protected waitForActivationFrame(generation: number): Promise<boolean> {
    return this.detailController.waitForActivationFrame(generation);
  }
  protected bindSourceChild = (element?: Element): void => { this.sourceController.bindSourceChild(element); };
  protected sourceAccepted = (snapshot: KnowledgeGraphSourceSnapshot): void => {
    this.sourceController.sourceAccepted(snapshot);
  };

  private get canonicalPinnedNodeIds(): readonly string[] {
    return canonicalIdentityList(this.pinnedNodeIds);
  }

  private get canonicalHiddenTypes(): readonly string[] {
    return canonicalIdentityList(this.hiddenTypes);
  }

  private async loadOptionalPath(): Promise<void> {
    await registerForRoot(this.renderRoot, [tag('path-strip')], () => import('../../lr-path-strip.js'));
  }

  private async loadOptionalDetails(): Promise<void> {
    await registerForRoot(this.renderRoot, [tag('entity-card'), tag('neighbor-list')],
      () => Promise.all([import('../../lr-entity-card.js'), import('../../lr-neighbor-list.js')]));
  }

  private readonly detailButtonPreload = new LazyPreloadGate(this);

  /** Preloads built-in detail popover children before revealing the popover. */
  private preloadDetailChildren(): Promise<unknown> | undefined {
    const detailsSlot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="details"]');
    if ((detailsSlot?.assignedNodes().length ?? 0) > 0) return undefined;
    const waits: Promise<unknown>[] = [];
    const loadButton = preloadLazyChildren(this, 'knowledge-graph-explorer', ['button']);
    if (loadButton) {
      this.detailButtonPreload.run(loadButton);
      waits.push(loadButton);
    }
    if (
      !this.optionalChildren.detailsReady
      && !this.optionalChildren.detailsFailed
      && (!isDefinedForRoot(this.renderRoot, tag('entity-card')) || !isDefinedForRoot(this.renderRoot, tag('neighbor-list')))
    ) {
      this.ensureOptionalChildren();
      if (this.optionalChildren.pending) waits.push(this.optionalChildren.pending);
    }
    return waits.length > 0 ? Promise.all(waits) : undefined;
  }

  private ensureOptionalChildren(): void {
    const path = this.pathElements.length > 0;
    const details = this.graphSource !== undefined
      ? !!this.sourceController.sourceEntity
      : !!this.selectedNodeId && this.index.nodeById.has(this.selectedNodeId);
    // A class added to the scope after a failure asks again.
    const missing = missingInScope(this.renderRoot, [tag('path-strip'), tag('entity-card'), tag('neighbor-list')]).length;
    this.optionalChildren.ensure(path, details, [this.path, this.selectedNodeId, missing]);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(
      this,
      this.optionalChildren.awaitUpdateComplete(super.getUpdateComplete(), () => this.getUpdateComplete()),
    );
  }

  override connectedCallback(): void {
    if (this.#detachReleaseTimer !== undefined) {
      globalThis.clearTimeout(this.#detachReleaseTimer);
      this.#detachReleaseTimer = undefined;
    }
    super.connectedCallback();
    if (this.#detachedReleased) {
      this.#detachedReleased = false;
      if (this.graphSource === undefined) this.index.rebuild(this.#indexInputs());
    }
    if (this.hasUpdated) {
      this.requestUpdate();
      this.detailController.resumePresetActivation();
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.focusedRow = this.focusedListRow();
    if (changed.has('query')) this.activeResult = 0;
    if (this.hasUpdated && (changed.has('nodes') || changed.has('edges'))) {
      const messages = this.inputLimitMessages((['nodes', 'edges'] as const).filter((prop) => changed.has(prop)));
      if (messages.length) this.announcements.announcePolite(messages.join(' '));
    }
    if (this.graphSource !== undefined) {
      if (changed.has('graphSource') && changed.get('graphSource') === undefined) this.index.clear();
      this.ensureOptionalChildren();
      return;
    }
    if (changed.has('selectedNodeId') && this.selectedNodeId !== null && !isNonBlankIdentity(this.selectedNodeId)) {
      this.selectedNodeId = null;
    }
    if (
      changed.has('nodes')
      || changed.has('edges')
      || changed.has('communities')
      || changed.has('graphSource')
    ) {
      this.index.rebuild(this.#indexInputs());
    }
    if (this.hoveredNodeId && !this.index.isVisibleNode(this.hoveredNodeId, this.hiddenTypes)) {
      this.hoveredNodeId = null;
    }
    if (
      (changed.has('nodes') || changed.has('hiddenTypes') || changed.has('graphSource'))
      && this.selectedNodeId
      && !this.index.isVisibleNode(this.selectedNodeId, this.hiddenTypes)
    ) {
      this.detailController.invalidateActivation();
      this.setInternalSelectedNodeId(null);
      if (this.popoverEl) this.popoverEl.open = false;
    }
    // A result keeps its button when the matches around it change, so the roving stop follows it.
    // After a removal it is the row that `updated()` focuses, so that focus starts no new update.
    const focusedId = this.focusedRow?.control.dataset['entityId'];
    if (focusedId) {
      const shown = this.matchingNodes()?.slice(0, SEARCH_RESULT_LIMIT) ?? [];
      const index = shown.findIndex((node) => node.id === focusedId);
      if (index >= 0) this.activeResult = index;
      else if (changed.has('query')) this.focusedRow = { ...this.focusedRow!, index: 0 };
      else this.activeResult = Math.max(0, Math.min(this.focusedRow!.index, shown.length - 1));
    }
    this.ensureOptionalChildren();
    if (
      this.hasUpdated
      && this.queryText.trim()
      && (changed.has('query')
        || changed.has('nodes')
        || changed.has('hiddenTypes')
        || changed.has('locale')
        || changed.has('strings'))
    ) {
      this.announcements.announcePolite(this.searchResultAnnouncement());
    }
  }

  /** The focused search result or pinned chip, read before a render that may remove it. */
  private focusedRow?: { readonly control: HTMLElement; readonly selector: string; readonly index: number };

  private focusedListRow(): typeof this.focusedRow {
    const control = shadowFocusTarget(this);
    if (!isHtmlElement(control)) return undefined;
    for (const selector of ['[part="search-result"] button', `[part="pinned"] ${tag('chip')}`]) {
      const index = [...this.renderRoot.querySelectorAll(selector)].indexOf(control);
      if (index >= 0) return { control, selector, index };
    }
    return undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const row = this.focusedRow;
    this.focusedRow = undefined;
    if (row && !row.control.isConnected) {
      const rows = this.renderRoot.querySelectorAll<HTMLElement>(row.selector);
      repairUnavailableControlFocus(row.control, [
        rows[Math.min(row.index, rows.length - 1)],
        this.renderRoot.querySelector<HTMLElement>('[part="search"]'),
      ]);
    }
    if (this.isConnected) {
      const hasPinned = this.canonicalPinnedNodeIds.length > 0;
      const hasDetails = this.graphSource !== undefined
        ? Boolean(this.sourceController.sourceEntity && this.sourceController.sourceDetailsOpen)
        : Boolean(this.selectedNodeId && this.index.nodeById.has(this.selectedNodeId));
      if (hasPinned || hasDetails) ensureLazyChildren(this, 'knowledge-graph-explorer', true);
      // Another update must not ask: a load that succeeds there would remove the notice while the
      // details stay closed. The next activation opens them.
      // A click can open them before this update, and its own request must keep its activation.
      const { popoverRequest } = this;
      const opening = popoverRequest?.id === this.selectedNodeId && popoverRequest.activation === this.detailController.activationGeneration;
      if (hasDetails && this.graphSource === undefined && changed.has('selectedNodeId') && !opening) void this.requestPopover();
    }
    if (this.graphSource !== undefined) {
      this.bindSourceChild(this.graphEl);
      return;
    }
    if (changed.has('camera') && this.view === '3d' && this.graphEl) {
      void this.detailController.reanchorAfterCameraUpdate(this.graphEl, this.camera);
    }
    if (changed.has('selectedNodeId')) this.detailController.handleSelectionUpdated();
  }

  /** False when a listener refused the selection or made one of its own. */
  private requestSelectedNodeId(value: string | null): boolean {
    if (Object.is(this.selectedNodeId, value)) return true;
    let accepted = false;
    const connected = this.isConnected;
    requestThenCommit({
      requestDetail: { selectedNodeId: value, previousSelectedNodeId: this.selectedNodeId },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-selection-change-request', detail, init),
      guard: this.selectionGuard,
      commit: () => { accepted = !connected || this.isConnected; },
    });
    return accepted;
  }

  private setInternalSelectedNodeId(value: string | null, request = false): boolean {
    if (Object.is(this.selectedNodeId, value)) return true;
    if (request && !this.requestSelectedNodeId(value)) return false;
    this.detailController.internalSelectionAssignment = { value };
    this.sourceController.sourceAssigned = true;
    this.selectedNodeId = value;
    this.sourceController.sourceAssigned = false;
    this.emit('lr-selection-change', {
      selectedNodeId: value,
      selectedNodeIds: value ? [value] : [],
      selectedEdgeIds: [],
    });
    return true;
  }

  override disconnectedCallback(): void {
    this.detailButtonPreload.cancel();
    this.sourceController.disconnect();
    this.optionalChildren.reset();
    this.detailController.disconnect();
    this.hoveredNodeId = null;
    super.disconnectedCallback();
    if (this.#detachReleaseTimer !== undefined) globalThis.clearTimeout(this.#detachReleaseTimer);
    this.#detachReleaseTimer = globalThis.setTimeout(() => {
      this.#detachReleaseTimer = undefined;
      if (!this.isConnected) {
        this.#detachedReleased = true;
        this.index.clear();
      }
    }, 0);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.optionalChildren.reset();
    this.announcements.adopted();
    this.sourceController.adopted();
    this.detailController.adopted();
    if (this.isConnected) this.detailController.resumePresetActivation();
  }

  private matchingNodes(): LyraGraphNode[] | undefined {
    return this.index.matchingNodes(this.queryText, this.effectiveLocale, this.#indexInputs());
  }

  private searchResultAnnouncement(matches = this.matchingNodes()): string {
    if (!matches) return '';
    return matches.length === 0
      ? this.localize('viewerSearchNoMatches')
      : this.localize('viewerSearchMatchCount', undefined, {
        count: getNumberFormat(this.effectiveLocale).format(matches.length),
        pluralCount: matches.length,
      });
  }

  private get computedDimmedNodeIds(): string[] {
    return this.index.dimmingProjection({
      inputs: this.#indexInputs(),
      highlight: this.highlight,
      query: this.queryText,
      locale: this.effectiveLocale,
      selectedNodeId: this.selectedNodeId,
      hoveredNodeId: this.hoveredNodeId,
    }).nodes;
  }

  private get computedDimmedLinkIds(): string[] {
    return this.index.dimmingProjection({
      inputs: this.#indexInputs(),
      highlight: this.highlight,
      query: this.queryText,
      locale: this.effectiveLocale,
      selectedNodeId: this.selectedNodeId,
      hoveredNodeId: this.hoveredNodeId,
    }).links;
  }

  private togglePin(id: string): void {
    if (!isNonBlankIdentity(id)) return;
    const pinnedNodeIds = this.canonicalPinnedNodeIds;
    const wasPinned = pinnedNodeIds.includes(id);
    if (!wasPinned && pinnedNodeIds.length >= PUBLIC_COLLECTION_ENTRY_LIMIT) return;
    const next = wasPinned
      ? pinnedNodeIds.filter((existing) => existing !== id)
      : [...pinnedNodeIds, id];
    const connected = this.isConnected;
    requestThenCommit({
      requestDetail: { pinnedNodeIds: next, previousPinnedNodeIds: [...pinnedNodeIds] },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-pin-change-request', detail, init),
      guard: this.pinGuard,
      commit: () => {
        if (connected && !this.isConnected) return;
        this.pinnedNodeIds = next;
        this.pinLiveText = this.localize(
          wasPinned ? 'graphExplorerUnpinned' : 'graphExplorerPinned',
          undefined,
          { label: this.index.nodeLabel(id, this.graphSource !== undefined, this.sourceController.sourceEntity) },
        );
        this.announcements.announcePolite(this.pinLiveText);
        this.emit('lr-pin-change', { pinnedNodeIds: next });
      },
    });
  }

  private requestPath(): void {
    const pinnedNodeIds = this.canonicalPinnedNodeIds;
    if (pinnedNodeIds.length !== 2) return;
    const [sourceNodeId, targetNodeId] = pinnedNodeIds as [string, string];
    this.emit('lr-path-request', { sourceNodeId, targetNodeId });
  }

  private emitHiddenTypes(): void {
    this.emit('lr-hidden-types-change', { hiddenTypes: this.hiddenTypes });
  }

  private onVisibilityChange = (event: CustomEvent<{ hiddenTypes: string[] }>): void => {
    event.stopPropagation();
    this.hiddenTypes = event.detail.hiddenTypes;
    this.emitHiddenTypes();
  };

  private onVisibilityChangeProposal = (event: CustomEvent<{ hiddenTypes: string[] }>): void => {
    event.stopPropagation();
    if (!this.requestHiddenTypes(event.detail.hiddenTypes)) event.preventDefault();
  };

  /** Tells whether nothing has been written since this call. For a guarded property the same value counts as well. */
  private watchWrites(guard: VetoWriteGuard, ...names: ('graphSource' | 'hiddenTypes' | 'nodeTypes')[]): () => boolean {
    const mark = guard.open();
    const values = names.map((name) => this[name]);
    return () => !guard.touchedSince(mark) && names.every((name, index) => this[name] === values[index]) && this.isConnected;
  }

  private watchTypeFilter(): () => boolean {
    return this.watchWrites(this.hiddenTypesGuard, 'graphSource', 'hiddenTypes', 'nodeTypes');
  }

  /** False when a listener refused the change, made one of its own or replaced the source. */
  private requestHiddenTypes(hiddenTypes: string[]): boolean {
    const previous = this.hiddenTypes;
    const unchanged = this.watchTypeFilter();
    return !this.emit(
      'lr-hidden-types-change-request',
      { hiddenTypes, previousHiddenTypes: isRuntimeArray(previous) ? [...previous] : [] },
      { cancelable: true },
    ).defaultPrevented && unchanged();
  }

  private onSearchInput = (event: CustomEvent<{ value: string }>): void => {
    event.stopPropagation();
    const value = event.detail.value;
    if (this.query === value) return;
    if (this.graphSource !== undefined) {
      this.sourceController.pendingSourceSearchInput = true;
      try {
        this.query = value;
      } finally {
        this.sourceController.pendingSourceSearchInput = false;
      }
      return;
    }
    this.query = value;
    this.emit('lr-search-change', {
      query: value,
      matchCount: this.matchingNodes()?.length ?? 0,
      matchCountExact: true,
      activeIndex: -1,
    });
  };

  private onEntityActivate = (event: CustomEvent<{ entityId: string }>): void => {
    event.stopPropagation();
    this.startAttempt(event.detail.entityId);
    void this.detailController.activateEntity(event.detail.entityId);
  };

  readonly #cameraMove = new AfterRender(this);

  /** Frames every visible node in the composed graph's viewport, forwarding to `lr-graph.fit()`. */
  fit(options?: { padding?: number | undefined }): void {
    this.#cameraMove.run(() => this.graphEl?.fit(options));
  }

  /** Alias of `fit()` with its default padding, named for a "reset view" toolbar action. */
  resetView(): void {
    this.fit();
  }

  /** Centers the camera on node `id`. A call just before insertion waits for the first render. */
  async focusNode(id: string, options?: { zoom?: number | undefined }): Promise<boolean> {
    if (this.graphSource === undefined) {
      const node = this.index.graphModel(this.#indexInputs()).nodes.find((candidate) => candidate.id === id);
      if (!node || !this.index.isVisibleGraphNode(node, this.hiddenTypes)) return false;
    }
    return new Promise((resolve) => {
      let pending = true;
      this.#cameraMove.run(() => {
        pending = false;
        resolve(this.graphEl?.focusNode(id, options) ?? false);
      }, () => {
        pending = false;
        resolve(false);
      });
      // The first update waits for connection. A later fit or focus owns its own request.
      if (!this.hasUpdated && !this.isConnected) {
        queueMicrotask(() => {
          if (pending && !this.isConnected) this.#cameraMove.cancel();
        });
      }
    });
  }

  private onGraphNodeEnter = (event: CustomEvent<{ nodeId: string }>): void => {
    if (this.highlight === 'hover') this.hoveredNodeId = event.detail.nodeId;
  };

  private onGraphNodeLeave = (event: CustomEvent<{ nodeId: string }>): void => {
    // Also outside hover mode: the pointer is gone when the mode comes back.
    if (this.hoveredNodeId === event.detail.nodeId) {
      this.hoveredNodeId = null;
    }
  };

  private searchResultButtonFromEvent(event: Event): HTMLButtonElement | null {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const button = element?.closest<HTMLButtonElement>('[part="search-result"] button');
    if (!button || button.getRootNode() !== this.renderRoot || button.disabled) return null;
    return button;
  }

  private onSearchResultsClick = (event: MouseEvent): void => {
    const button = this.searchResultButtonFromEvent(event);
    const entityId = button?.dataset['entityId'];
    if (!entityId) return;
    this.startAttempt(entityId);
    void this.detailController.activateEntity(entityId);
  };

  private onSearchResultsFocusIn = (event: FocusEvent): void => {
    const button = this.searchResultButtonFromEvent(event);
    if (!button) return;
    const index = Number(button.dataset['index']);
    if (Number.isInteger(index) && index >= 0) this.activeResult = index;
  };

  private onResultKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const buttons = [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="search-result"] button')];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const next = resolveListMove(event, {
      count: buttons.length,
      current: index,
      orientation: 'vertical',
      wrap: false,
      clamp: true,
      isAvailable: (i) => isRovingTargetAvailable(buttons[i]!),
    });
    if (next === null) return;
    event.preventDefault();
    this.activeResult = next;
    buttons[next]?.focus();
  };

  private inputLimitMessages(properties: readonly ('nodes' | 'edges')[] = ['nodes', 'edges']): string[] {
    const messages: string[] = [];
    if (this.graphSource !== undefined) return messages;
    for (const prop of properties) {
      const loss = publicCollectionTruncation(this, prop);
      if (!loss) continue;
      const format = getNumberFormat(this.effectiveLocale);
      messages.push(this.localize(prop === 'nodes' ? 'graphNodeLimit' : 'graphEdgeLimit', undefined, {
        shown: format.format(loss.retained),
        total: format.format(loss.source),
      }));
    }
    return messages;
  }

  override render(): TemplateResult {
    const groupLabel = retrievalSemanticLabel(
      this,
      this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('graphExplorerLabel'),
    );
    const groupRole = retrievalSemanticRole(this, 'group');
    const matches = this.matchingNodes();
    const shownMatches = matches?.slice(0, SEARCH_RESULT_LIMIT) ?? [];
    const detailsLimit = publicCollectionTruncation(this, 'entityDetails');
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const inputs = this.#indexInputs();
    const model = this.graphModel;
    const pinnedNodeIds = this.canonicalPinnedNodeIds;
    const hiddenTypes = this.canonicalHiddenTypes;
    const sourceEntity = this.sourceController.sourceEntity;
    const selectedEntity = this.graphSource !== undefined
      ? sourceEntity
      : this.selectedNodeId
        ? this.index.nodeById.get(this.selectedNodeId)
        : undefined;
    const isPinned = this.selectedNodeId != null && pinnedNodeIds.includes(this.selectedNodeId);
    const dimmedDeps = [this.highlight, matches, this.selectedNodeId, this.hoveredNodeId, model];
    const detailDeps = [this.selectedNodeId, model, hiddenTypes, this.entityDetails, sourceEntity];
    const sourceFilter = this.sourceController.sourceFilter;
    const sourceCurrent = this.sourceController.sourceCurrent();
    const renderedSource = this.graphSource;
    const renderedEpoch = this.sourceController.sourceEpoch;
    const renderedOwner = this.ownerDocument;
    const actionCurrent = renderedSource !== undefined
      ? sourceCurrent
      : () => this.graphSource === undefined
        && this.sourceController.sourceEpoch === renderedEpoch
        && this.isConnected
        && this.ownerDocument === renderedOwner;
    return html`<div
        part="base"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
        @lr-entity-select=${this.onEntityActivate}
      >
        <div part="toolbar">
          <lr-input .strings=${this.strings}
            part="search"
            type="search"
            .value=${this.queryText}
            placeholder=${this.localize('graphExplorerSearchPlaceholder')}
            @lr-input=${this.onSearchInput}
            @input=${stopOwnedEvent}
            @change=${stopOwnedEvent}
            @lr-change=${stopOwnedEvent}
            @lr-change-request=${stopOwnedEvent}
            @lr-clear=${stopOwnedEvent}
            @lr-input-settled=${stopOwnedEvent}
            @lr-invalid=${stopOwnedEvent}
            @focus=${stopOwnedEvent}
            @blur=${stopOwnedEvent}
          ></lr-input>
          ${this.withoutLegend
            ? nothing
            : html`<lr-graph-legend
                part="legend"
                .strings=${this.strings}
                .types=${model.nodeTypes}
                .hiddenTypes=${hiddenTypes}
                @lr-visibility-change-request=${this.onVisibilityChangeProposal}
                @lr-visibility-change=${this.onVisibilityChange}
              ></lr-graph-legend>`}
        </div>
        ${this.graphSource !== undefined && sourceFilter.empty
          ? html`<p part="source-status">${this.localize(sourceFilter.invalid ? 'statusError' : 'graphExplorerAllTypesHidden')}</p><button type="button" part="source-clear" data-source-clear-types @click=${() => { if (!sourceCurrent() || !this.requestHiddenTypes([])) return; this.hiddenTypes = []; this.emitHiddenTypes(); }}>${this.localize('graphExplorerClearTypes')}</button>`
          : nothing}
        ${this.popoverPart.any ? html`<p part="load-error">${this.localize('agentQuestionFormLoadFailed')}</p>` : renderMissingNotice(this)}
        ${this.inputLimitMessages().map((message) => html`<p part="input-limit" role="note">${message}</p>`)}
        ${detailsLimit
          ? html`<p part="details-limit" role="note">${this.localize('graphDataListLimit', undefined, {
            shown: numberFormat.format(detailsLimit.retained),
            total: numberFormat.format(detailsLimit.source),
          })}</p>`
          : nothing}
        ${matches
          ? html`
              <div
                part="search-results"
                role="list"
                aria-label=${this.localize('graphExplorerSearchResultsLabel')}
                @click=${this.onSearchResultsClick}
                @focusin=${this.onSearchResultsFocusIn}
                @keydown=${this.onResultKeyDown}
              >
                ${matches.length === 0
                  ? html`<div part="search-empty" role="listitem"
                      >${this.localize('viewerSearchNoMatches')}</div
                    >`
                  : repeat(
                    shownMatches,
                    (n) => n.id,
                    (n, index) => html`<div part="search-result" role="listitem"
                        ><button
                          type="button"
                          data-index=${index}
                          data-entity-id=${n.id}
                          tabindex=${index === Math.min(this.activeResult, shownMatches.length - 1) ? '0' : '-1'}
                        >${n.label || n.accessibleLabel || n.id}</button
                      ></div>`,
                  )}
              </div>
              ${matches.length > SEARCH_RESULT_LIMIT
                ? html`<p part="search-limit" role="note">${this.localize('graphExplorerSearchLimit', undefined, {
                  shown: numberFormat.format(SEARCH_RESULT_LIMIT),
                  total: numberFormat.format(matches.length),
                })}</p>`
                : nothing}
              <div class="sr-only" aria-hidden="true"
                >${this.searchResultAnnouncement(matches)}</div
              >
            `
          : nothing}
        ${pinnedNodeIds.length
          ? html`
              <div part="pinned">
                <span part="pinned-heading"
                  >${this.localize('graphExplorerPinnedHeading')}</span
                >
                ${repeat(
                  pinnedNodeIds,
                  (id) => id,
                  (id) => html`<lr-chip
                    .strings=${this.strings}
                    removable
                    @lr-remove=${(event: Event) => {
                      event.stopPropagation();
                      if (actionCurrent()) this.togglePin(id);
                    }}
                    >${this.index.nodeLabel(id, this.graphSource !== undefined, sourceEntity)}</lr-chip
                  >`,
                )}
                ${pinnedNodeIds.length === 2
                  ? html`<lr-button .strings=${this.strings} size="s" @focus=${stopOwnedEvent} @blur=${stopOwnedEvent}
                      @click=${() => { if (actionCurrent()) this.requestPath(); }}
                      >${this.localize('graphExplorerFindPath')}</lr-button
                    >`
                  : nothing}
              </div>
            `
          : nothing}
        <div class="sr-only" aria-hidden="true">${this.pinLiveText}</div>
        ${this.pathElements.length
          ? this.optionalChildren.pathReady
            ? html`<lr-path-strip
              part="path"
              .strings=${this.strings}
              .path=${this.pathElements}
            ></lr-path-strip>`
            : html`<p part="path">${this.localize(this.optionalChildren.pathFailed ? 'statusError' : 'loading')}</p>`
          : nothing}
        <lr-graph
          part="graph"
          .strings=${this.strings}
          .nodes=${model.nodes}
          .edges=${model.links}
          .nodeTypes=${model.nodeTypes}
          .communities=${model.communities}
          .hiddenTypes=${hiddenTypes}
          .selectedNodeIds=${guard([this.selectedNodeId], () => (this.selectedNodeId ? [this.selectedNodeId] : []))}
          .dimmedNodeIds=${guard(dimmedDeps, () => this.computedDimmedNodeIds)}
          .dimmedEdgeIds=${guard(dimmedDeps, () => this.computedDimmedLinkIds)}
          renderer=${this.renderer}
          .view=${this.view}
          .engine=${this.engine}
          .nodeRenderer=${this.nodeRenderer}
          .glow=${this.glow}
          .camera=${this.camera}
          fit-to=${this.fitTo}
          node-labels=${this.nodeLabels ?? nothing}
          width=${typeof this.width === 'string' ? this.width : finiteRange(this.width, 800, 1)}
          height=${typeof this.height === 'string' ? this.height : finiteRange(this.height, 600, 1)}
          @lr-node-activate=${this.detailController.onGraphNodeClick}
          @pointerup=${this.detailController.onGraphNativePointerUp}
          @click=${this.detailController.onGraphNativeClick}
          @lr-node-enter=${this.onGraphNodeEnter}
          @lr-node-leave=${this.onGraphNodeLeave}
          @lr-viewport-change=${this.detailController.onGraphViewportChange}
          @lr-camera-change=${this.detailController.onGraphViewportChange}
          @lr-graph-view-change=${(event: CustomEvent<{ view: LyraGraphView }>) => { this.view = event.detail.view; }}
          ${ref(this.bindSourceChild)}
        ></lr-graph>
        <lr-popover
          part="detail-popover"
          popup-role="dialog"
          .strings=${this.strings}
          @lr-show=${stopOwnedEvent}
          @lr-after-show=${stopOwnedEvent}
          @lr-hide=${this.detailController.onPopoverHide}
          @lr-after-hide=${stopOwnedEvent}
        ><slot name="details"
            >${selectedEntity && (this.graphSource === undefined || this.sourceController.sourceDetailsOpen)
              ? this.optionalChildren.detailsFailed ? html`<p part="detail-card">${this.localize('statusError')}</p>` : html`<lr-entity-card
                    part="detail-card"
                    .strings=${this.strings}
                    .entity=${guard(detailDeps, () => (this.selectedNodeId ? this.index.entityFor(this.selectedNodeId, inputs) ?? null : null))}
                    .types=${model.nodeTypes}
                    community-label=${this.index.communityLabelFor(selectedEntity.communityId)}
                  ><lr-neighbor-list
                      part="detail-neighbors"
                      .strings=${this.strings}
                      .graphSource=${this.graphSource}
                      .centerKey=${this.graphSource !== undefined && this.selectedNodeId ? `node:${this.selectedNodeId}` : null}
                      .sourceNodeTypes=${sourceFilter.nodeTypes}
                      .rows=${guard(detailDeps, () => (this.graphSource === undefined ? this.index.neighborRowsFor(this.selectedNodeId!, inputs) : []))}
                      .types=${model.nodeTypes}
                      expandable
                    ></lr-neighbor-list><slot name="detail-body"></slot><lr-button
                      slot="actions"
                      size="s"
                      ?disabled=${!isPinned && pinnedNodeIds.length >= PUBLIC_COLLECTION_ENTRY_LIMIT}
                      .strings=${this.strings}
                      @focus=${stopOwnedEvent}
                      @blur=${stopOwnedEvent}
                      @click=${() => actionCurrent() && this.selectedNodeId && this.togglePin(this.selectedNodeId)}
                    >${this.localize(isPinned ? 'graphExplorerUnpin' : 'graphExplorerPin')}</lr-button
                    ><slot name="detail-actions" slot="actions"></slot></lr-entity-card>`
              : nothing}</slot
          ></lr-popover>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-knowledge-graph-explorer': LyraKnowledgeGraphExplorer;
  }
}
