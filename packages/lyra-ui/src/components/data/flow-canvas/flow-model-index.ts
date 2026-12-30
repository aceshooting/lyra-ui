import { projectStringList } from '../../../internal/data-descriptors.js';
import { MAX_FLOW_COLLECTION_ENTRIES } from '../../../internal/flow-model.js';
import { FlowViewportIndex } from './flow-viewport-index.js';
import { finiteNumber } from '../../../internal/numbers.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { flowEdgeBounds, flowNodeBounds, type ResolvedFlowNode } from './flow-geometry.js';
import type { FlowListEntry } from './flow-list.js';
import type { FlowNode, FlowEdge } from './flow-types.js';
import type { FlowViewport } from './flow-viewport.js';

export interface RovingItem {
  kind: 'node' | 'edge';
  id: string;
  disabled?: boolean;
}

// Keep valid requested ids even before the model or the corresponding source scene arrives.
export class FlowSelection {
  #requested: readonly string[] = Object.freeze([]);
  ids: readonly string[] = Object.freeze([]);

  assign(value: unknown): void {
    // Descriptor reads: a revoked or trapping collection, or an accessor-backed entry, selects
    // nothing instead of throwing out of the setter or running caller getters.
    const candidates = projectStringList(value, MAX_FLOW_COLLECTION_ENTRIES) ?? [];
    const selected = new Set<string>();
    for (const candidate of candidates) {
      if (candidate.trim().length > 0) selected.add(candidate);
    }
    this.#requested = Object.freeze([...selected]);
  }

  resolve(items?: ReadonlyMap<string, unknown>): void {
    if (!items) {
      this.ids = this.#requested;
      return;
    }
    const selected = this.#requested.filter(id => items.has(id));
    this.ids = selected.length === this.#requested.length ? this.#requested : Object.freeze(selected);
  }
}

interface ModelHost {
  readonly orientation: LyraOrientation;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly withoutEdgeSelection: boolean;
}

interface ModelInputs {
  nodes(): readonly FlowNode[];
  edges(): readonly FlowEdge[];
  /** The list order while the list presentation is shown; it has no edge controls. */
  list(): readonly FlowListEntry[] | undefined;
  reserveNodes(ids: Set<string>): void;
}

/** Identity-keyed graph indexes, spatial order and viewport culling. Input getters also
 *  see writes made by a listener before the next reactive update. */
export class FlowModelIndex {
  constructor(
    private readonly host: ModelHost,
    private readonly autoPositions: ReadonlyMap<string, { x: number; y: number }>,
    private readonly inputs: ModelInputs,
  ) {}

  #visibleGeometry?: Map<string, ResolvedFlowNode>;
  #visibleViewport = -1;
  #visibleWidth = -1;
  #visibleHeight = -1;
  hasUnpositionedNodes = false;
  readonly #nodeModelOrder = new Map<string, number>();
  readonly #edgeModelOrder = new Map<string, number>();
  nodeViewportIndex?: FlowViewportIndex<FlowNode>;
  edgeViewportIndex?: FlowViewportIndex<FlowEdge>;
  #baseVisibleNodes: readonly FlowNode[] = [];
  #baseVisibleEdges: readonly FlowEdge[] = [];
  renderedNodes: readonly FlowNode[] = [];
  renderedEdges: readonly FlowEdge[] = [];
  rovingCache?: { items: RovingItem[]; nodeIndex: Map<string, number>; edgeIndex: Map<string, number> };
  readonly nodeIncidentEdges = new Map<string, string[]>();
  #indexedNodes?: readonly FlowNode[];
  #indexedEdges?: readonly FlowEdge[];
  readonly nodesById = new Map<string, FlowNode>();
  readonly edgesById = new Map<string, FlowEdge>();
  readonly #outgoingTargets = new Map<string, Set<string>>();
  #connectTargets?: { source: string; targets: FlowNode[] };
  fallbackEdges: FlowEdge[] = [];

  ensure(): void {
    const nodes = this.inputs.nodes(), edges = this.inputs.edges();
    if (nodes === this.#indexedNodes && edges === this.#indexedEdges) return;
    this.#connectTargets = undefined;
    if (nodes !== this.#indexedNodes) {
      this.#indexedNodes = nodes;
      this.nodesById.clear();
      this.#nodeModelOrder.clear();
      this.hasUnpositionedNodes = false;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]!;
        this.#nodeModelOrder.set(node.id, i);
        if (!node.position) this.hasUnpositionedNodes = true;
        if (!this.nodesById.has(node.id)) this.nodesById.set(node.id, node);
      }
    }
    if (edges !== this.#indexedEdges) {
      this.#indexedEdges = edges;
      this.edgesById.clear();
      this.#outgoingTargets.clear();
      this.#edgeModelOrder.clear();
      const incident = this.nodeIncidentEdges;
      incident.clear();
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i]!;
        this.#edgeModelOrder.set(edge.id, i);
        if (!this.edgesById.has(edge.id)) this.edgesById.set(edge.id, edge);
        let targets = this.#outgoingTargets.get(edge.source);
        if (!targets) this.#outgoingTargets.set(edge.source, targets = new Set());
        targets.add(edge.target);
        (incident.get(edge.source) ?? incident.set(edge.source, []).get(edge.source)!).push(edge.id);
        if (edge.target !== edge.source) {
          (incident.get(edge.target) ?? incident.set(edge.target, []).get(edge.target)!).push(edge.id);
        }
      }
    }
    this.fallbackEdges = edges.filter(edge => !this.nodesById.has(edge.source) || !this.nodesById.has(edge.target));
  }

  /** The current model node with `id`, from the identity-keyed index (re-indexed after a model write). */
  nodeOf(id: string): FlowNode | undefined {
    this.ensure();
    return this.nodesById.get(id);
  }

  nodePosition(node: FlowNode): { x: number; y: number } {
    const position = node.position ?? this.autoPositions.get(node.id) ?? { x: 0, y: 0 };
    return { x: finiteNumber(position.x, 0), y: finiteNumber(position.y, 0) };
  }

  /** The distinct nodes with an edge into `id`, in edge order. */
  predecessorsOf(id: string): FlowNode[] {
    this.ensure();
    const found = new Set<FlowNode>();
    for (const edgeId of this.nodeIncidentEdges.get(id) ?? []) {
      const edge = this.edgesById.get(edgeId);
      const source = edge?.target === id && edge.source !== id ? this.nodesById.get(edge.source) : undefined;
      if (source) found.add(source);
    }
    return [...found];
  }

  /** Reject duplicates across handles in the same direction. Reverse edges remain valid. */
  isInvalidConnectTarget(state: { sourceId: string }, hoveredId: string): boolean {
    this.ensure();
    const source = this.nodesById.get(state.sourceId);
    const target = this.nodesById.get(hoveredId);
    return !source || !target || source.disabled === true || target.disabled === true || hoveredId === state.sourceId ||
      this.#outgoingTargets.get(state.sourceId)?.has(hoveredId) === true;
  }

  /** Disabled nodes cannot acquire new connections. Existing edges remain intact. */
  eligibleConnectTargets(sourceId: string): FlowNode[] {
    this.ensure();
    if (this.#connectTargets?.source === sourceId) return this.#connectTargets.targets;
    const linked = this.#outgoingTargets.get(sourceId);
    const targets = this.inputs.nodes().filter(node => node.id !== sourceId && !node.disabled && !linked?.has(node.id));
    this.#connectTargets = { source: sourceId, targets };
    return targets;
  }

  /** Build tab order and absolute lookup indices together. Stubs lack focusable controls. */
  get roving() {
    if (this.rovingCache) return this.rovingCache;
    this.ensure();
    const list = this.inputs.list();
    if (list) {
      const items: RovingItem[] = list.map(({ node }) => ({ kind: 'node', id: node.id, disabled: node.disabled === true }));
      return this.rovingCache = {
        items, nodeIndex: new Map(items.map(({ id }, i) => [id, i])), edgeIndex: new Map(),
      };
    }
    const horizontal = this.host.orientation === 'horizontal';
    const keyed = this.inputs.nodes().map(node => {
      const { x, y } = this.nodePosition(node);
      return { node, main: horizontal ? x : y, cross: horizontal ? y : x };
    });
    keyed.sort((a, b) => a.main - b.main || a.cross - b.cross);
    const nodeIndex = new Map<string, number>();
    const edgeIndex = new Map<string, number>();
    const items: RovingItem[] = keyed.map(({ node }, i) => {
      nodeIndex.set(node.id, i);
      return { kind: 'node', id: node.id, disabled: node.disabled === true };
    });
    for (const { id, source, target } of this.host.withoutEdgeSelection ? [] : this.inputs.edges()) {
      if (!nodeIndex.has(source) || !nodeIndex.has(target)) continue;
      edgeIndex.set(id, items.length);
      items.push({ kind: 'edge', id });
    }
    return this.rovingCache = { items, nodeIndex, edgeIndex };
  }

  #reserveEndpoints(id: string, reserved: Set<string>): void {
    const edge = this.edgesById.get(id);
    if (edge) { reserved.add(edge.source); reserved.add(edge.target); }
  }

  /** Whether the visible items were last selected for the size `surface` has now. */
  visibleFor(surface: HTMLElement): boolean {
    return this.#visibleWidth === surface.clientWidth && this.#visibleHeight === surface.clientHeight;
  }

  selectRenderedGeometry(
    resolved: Map<string, ResolvedFlowNode>,
    camera: FlowViewport,
    viewportRevision: number,
    item: RovingItem | undefined,
  ): void {
    if (this.#visibleGeometry !== resolved) {
      this.#visibleGeometry = resolved;
      this.#visibleViewport = -1;
      this.nodeViewportIndex = new FlowViewportIndex(this.inputs.nodes().map(node => ({
        value: node, bounds: flowNodeBounds(resolved.get(node.id)!),
      })));
      this.edgeViewportIndex = new FlowViewportIndex(this.inputs.edges().flatMap(edge => {
        const bounds = flowEdgeBounds(edge, resolved);
        return bounds ? [{ value: edge, bounds }] : [];
      }));
    }
    if (this.#visibleViewport !== viewportRevision) {
      this.#visibleViewport = viewportRevision;
      const width = camera.surface?.clientWidth || this.host.clientWidth;
      const height = camera.surface?.clientHeight || this.host.clientHeight;
      this.#visibleWidth = width;
      this.#visibleHeight = height;
      const left = -camera.panX / camera.zoom, top = -camera.panY / camera.zoom;
      const bounds = { left, top, right: left + width / camera.zoom, bottom: top + height / camera.zoom };
      this.#baseVisibleNodes = width && height ? this.nodeViewportIndex!.query(bounds) : this.inputs.nodes();
      this.#baseVisibleEdges = width && height ? this.edgeViewportIndex!.query(bounds) : this.inputs.edges();
    }
    // Queries already return model order. Reservations cannot add anything to a complete scene.
    if (this.#baseVisibleNodes.length === this.nodesById.size && this.#baseVisibleEdges.length === this.edgesById.size) {
      this.renderedNodes = this.#baseVisibleNodes;
      this.renderedEdges = this.#baseVisibleEdges;
      return;
    }
    const nodeIds = new Set(this.#baseVisibleNodes.map(node => node.id));
    const edgeIds = new Set(this.#baseVisibleEdges.map(edge => edge.id));
    const reserved = new Set(this.host.selectedNodeIds);
    this.inputs.reserveNodes(reserved);
    if (item?.kind === 'node') reserved.add(item.id);
    for (const id of this.host.selectedEdgeIds) {
      edgeIds.add(id);
      this.#reserveEndpoints(id, reserved);
    }
    if (item?.kind === 'edge') {
      edgeIds.add(item.id);
      this.#reserveEndpoints(item.id, reserved);
    }
    for (const id of reserved) {
      nodeIds.add(id);
      for (const edge of this.nodeIncidentEdges.get(id) ?? []) edgeIds.add(edge);
    }
    this.renderedNodes = [...nodeIds].flatMap(id => this.nodesById.get(id) ?? [])
      .sort((a, b) => this.#nodeModelOrder.get(a.id)! - this.#nodeModelOrder.get(b.id)!);
    this.renderedEdges = [...edgeIds].flatMap(id => this.edgesById.get(id) ?? [])
      .sort((a, b) => this.#edgeModelOrder.get(a.id)! - this.#edgeModelOrder.get(b.id)!);
  }
}
