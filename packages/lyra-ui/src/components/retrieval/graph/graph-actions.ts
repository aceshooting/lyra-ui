import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import type { LyraGraphCommunity } from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';
import type { EdgeDetail, GraphHost, GraphMessages, LyraGraphPickKind, SimLink, SimNode } from './graph-host.js';
import type { GraphScene } from './graph-scene.js';
import type { GraphViewport } from './graph-viewport.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { Graph2dActions, Graph2dActionsOptions } from './graph-2d-actions.js';

const EXPAND_KEY_INTERVAL_MS = 500;

interface ActionOptions {
  columnsInvalid(): boolean;
  activeItem(): number;
  activateItem(index: number): void;
  scheduleCanvasDraw(): void;
}

const ACTIONS_OWN_KEYS: ReadonlySet<PropertyKey> = new Set([
  'onCommunityClick',
  'emitSelectionIntent',
  'clearSelection',
  'selectionActionAuthority',
  'onNodeClick',
  'onLinkClick',
  'linkHoverDetail',
  'emitEdgeHover',
  'attach2d',
  'actions2dOptions',
]);
const ACTIONS_FALLBACK_METHODS: ReadonlySet<PropertyKey> = new Set([
  'retireSvgHover',
  'focusGraphItemElement',
]);

// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export interface GraphActions extends Graph2dActions {}

/** Shared activation and controlled selection intent, with lazy 2D hover and keyboard roving delegation. */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export class GraphActions {
  #actions2d?: Graph2dActions;
  #applyOverrides!: (runtime: Graph2dActions) => void;
  #lastActivation?: { id: string; time: number };
  svgCursorItems: (HTMLElement | SVGElement)[] = [];

  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly catalog: GraphSourceNavigator,
    private readonly messages: GraphMessages,
    private readonly options: ActionOptions,
  ) {
    const { proxy, applyPendingOverrides } = createLazySurfaceProxy<GraphActions, Graph2dActions>(
      this,
      () => this.#actions2d,
      ACTIONS_OWN_KEYS,
      ACTIONS_FALLBACK_METHODS,
    );
    this.#applyOverrides = applyPendingOverrides;
    return proxy;
  }

  actions2dOptions(): Graph2dActionsOptions {
    return {
      activeItem: () => this.options.activeItem(),
      activateItem: (index) => this.options.activateItem(index),
      scheduleCanvasDraw: () => this.options.scheduleCanvasDraw(),
      linkHoverDetail: (link) => this.linkHoverDetail(link),
      emitEdgeHover: (phase, detail) => this.emitEdgeHover(phase, detail),
    };
  }

  attach2d(actions2d: Graph2dActions): void {
    if (this.#actions2d) return;
    this.#applyOverrides(actions2d);
    this.#actions2d = actions2d;
  }

  onCommunityClick(community: LyraGraphCommunity): void {
    this.messages.emit('lr-community-activate', { communityId: community.id });
  }

  emitSelectionIntent(
    kind: LyraGraphPickKind,
    id: string,
    toggle: boolean
  ): void {
    if (this.host.selectionMode === 'none') return;
    const selected = this.scene.isSelected(kind, id);
    const time = this.viewport.ownerWindow?.performance.now() ?? 0;
    // Only a node expands on a double activation; a second edge press is a plain toggle.
    const repeat =
      kind === 'node' &&
      this.#lastActivation?.id === id &&
      time - this.#lastActivation.time <= EXPAND_KEY_INTERVAL_MS;
    this.#lastActivation = kind === 'node' ? { id, time } : undefined;
    if (this.host.selectionMode === 'single' || !toggle) {
      if (this.host.selectionMode === 'single' && selected) {
        if (!repeat)
          this.messages.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
        return;
      }
      this.messages.emit(
        'lr-selection-change',
        kind === 'node'
          ? { selectedNodeIds: [id], selectedEdgeIds: [] }
          : { selectedNodeIds: [], selectedEdgeIds: [id] }
      );
      return;
    }
    const nodes = canonicalIdentityList(this.host.selectedNodeIds);
    const edges = canonicalIdentityList(this.host.selectedEdgeIds);
    const ids = kind === 'node' ? nodes : edges;
    // An oversized list would invalidate the entire immutable event detail.
    if (!selected && ids.length >= PUBLIC_COLLECTION_ENTRY_LIMIT) return;
    const next = selected ? ids.filter((entry) => entry !== id) : [...ids, id];
    this.messages.emit('lr-selection-change', {
      selectedNodeIds: kind === 'node' ? next : nodes,
      selectedEdgeIds: kind === 'link' ? next : edges,
    });
  }

  clearSelection(): void {
    if (this.host.selectionMode === 'none') return;
    if (
      !canonicalIdentityList(this.host.selectedNodeIds).length &&
      !canonicalIdentityList(this.host.selectedEdgeIds).length
    )
      return;
    this.messages.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
  }

  selectionActionAuthority(): () => boolean {
    const current = this.catalog.sourceAuthority();
    const selectedNodes = this.host.selectedNodeIds, selectedEdges = this.host.selectedEdgeIds;
    const nodes = this.host.nodes, edges = this.host.edges, columns = this.host.graphColumns;
    const view = this.host.view, renderer = this.host.renderer, mode = this.host.selectionMode;
    const hiddenTypes = this.host.hiddenTypes;
    return () => current() && selectedNodes === this.host.selectedNodeIds && selectedEdges === this.host.selectedEdgeIds &&
      view === this.host.view && renderer === this.host.renderer && mode === this.host.selectionMode && hiddenTypes === this.host.hiddenTypes &&
      (this.catalog.sourceMode || (columns === this.host.graphColumns && !this.options.columnsInvalid() &&
        (columns !== undefined || (nodes === this.host.nodes && edges === this.host.edges))));
  }

  onNodeClick(node: SimNode, e?: MouseEvent | KeyboardEvent): void {
    if (this.catalog.sourceDiagramBlocked) return;
    const current = this.selectionActionAuthority();
    const detail = { nodeId: node.id, x: node.x ?? 0, y: node.y ?? 0 };
    this.messages.emit('lr-node-activate', { ...detail });
    if (current()) this.emitSelectionIntent('node', node.id, !!(e?.ctrlKey || e?.metaKey));
  }

  onLinkClick(link: SimLink, e?: MouseEvent | KeyboardEvent): void {
    if (this.catalog.sourceDiagramBlocked) return;
    const current = this.selectionActionAuthority();
    this.messages.emit('lr-edge-activate', this.linkHoverDetail(link));
    if (current()) this.emitSelectionIntent(
      'link',
      this.scene.linkKey(link),
      !!(e?.ctrlKey || e?.metaKey)
    );
  }

  linkHoverDetail(link: SimLink): EdgeDetail {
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

  emitEdgeHover(phase: 'enter' | 'leave', detail: EdgeDetail): void {
    this.messages.emit(phase === 'enter' ? 'lr-edge-enter' : 'lr-edge-leave', { ...detail });
  }
}
