import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { fitTransform, type FitBounds } from '../../../internal/fit-transform.js';
import { trackLazyChildLoad } from '../../../internal/lazy-children.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { flowAutoLayout as FlowAutoLayoutFn } from './flow-auto-layout.js';
import type { DragEdgeRef } from './flow-drag-edges.js';
import {
  flowEdgeBounds,
  flowNodeBounds,
  type ResolvedFlowNode,
} from './flow-geometry.js';
import type { FlowSourceBridge } from './flow-lazy-bridges.js';
import type { FlowModelIndex } from './flow-model-index.js';
import type {
  FlowEdge,
  FlowNode,
  FlowRunDecoration,
  FlowStructureSnapshot,
} from './flow-types.js';
import type { FlowViewport, OwnedAnimationFrame } from './flow-viewport.js';

let autoLayoutFn: typeof FlowAutoLayoutFn | undefined;
let autoLayoutPromise: Promise<typeof FlowAutoLayoutFn> | undefined;
const importAutoLayout = (): Promise<{ readonly flowAutoLayout: typeof FlowAutoLayoutFn }> => import('./flow-auto-layout.js');
let importLayout = importAutoLayout;

/** @internal Forgets the loaded layout and optionally replaces its import for tests. */
export function setFlowAutoLayoutLoaderForTest(load = importAutoLayout): void {
  autoLayoutFn = undefined;
  autoLayoutPromise = undefined;
  importLayout = load;
}

function loadFlowAutoLayout(): Promise<typeof FlowAutoLayoutFn> {
  if (autoLayoutFn) return Promise.resolve(autoLayoutFn);
  return (autoLayoutPromise ??= importLayout().then(
    (mod) => {
      autoLayoutFn = mod.flowAutoLayout;
      return mod.flowAutoLayout;
    },
    (error: unknown) => {
      autoLayoutPromise = undefined;
      throw error;
    },
  ));
}

const DEFAULT_FIT_PADDING = 24;

interface FlowFocusNodeOptions {
  /** Zoom to center the node at. Ignored with `reveal` and in the list presentation. */
  readonly zoom?: number | undefined;
  /** Focuses the node the way the arrow keys do: zoom stays, and the viewport pans only when the
   *  node lies outside it. Works while the canvas is `readonly`. */
  readonly reveal?: boolean | undefined;
}

export interface FlowLayoutCoordinatorHost extends LyraElement {
  readonly orientation: LyraOrientation;
  readonly readonly: boolean;
}

export interface FlowLayoutCoordinatorHooks {
  readonly hasSource: () => boolean;
  readonly listShown: () => boolean;
  readonly modelNodes: () => readonly FlowNode[];
  readonly modelEdges: () => readonly FlowEdge[];
  readonly zoomBounds: () => { min: number; max: number };
  /** The lowest zoom of the first framing, within the zoom bounds. */
  readonly initialMinZoom: () => number;
  readonly safeLayerGap: () => number;
  readonly safeNodeGap: () => number;
  readonly decorationOf: (id: string) => Readonly<FlowRunDecoration> | undefined;
  readonly nodeSize: (id: string) => { width: number; height: number };
  readonly resolvedNode: (node: FlowNode) => ResolvedFlowNode;
  readonly onViewportRevision: () => void;
  readonly requestOwnerAnimationFrame: (callback: FrameRequestCallback) => OwnedAnimationFrame | null;
  readonly onFocusNode: (id: string) => void;
  readonly emitLayoutChange: (positions: Record<string, { x: number; y: number }>, truncated: boolean) => void;
  readonly announceLayoutLimit: () => void;
  readonly getLayoutTruncated: () => boolean;
  readonly setLayoutTruncated: (truncated: boolean) => void;
}

/** Coordinates node measurement, ResizeObserver tracking, auto-layout, camera framing, and companion snapshots. */
export class FlowLayoutCoordinator {
  measuredSizes = new Map<string, { width: number; height: number }>();
  readonly nodeWrappers = new Map<string, HTMLElement>();
  readonly edgeWrappers = new Map<string, SVGElement>();
  readonly observedNodeEls = new Set<Element>();
  readonly resizeObserver: OwnedResizeObserver;
  renderResolved?: Map<string, ResolvedFlowNode>;
  companionStructure?: Pick<FlowStructureSnapshot, 'nodes' | 'edges'>;
  layoutRaf: OwnedAnimationFrame | null = null;
  geometryRaf: OwnedAnimationFrame | null = null;
  companionRaf: OwnedAnimationFrame | null = null;

  readonly #fallbackSizes = new Map<Element, { width: number; height: number }>();
  #fallbackPassDepth = 0;
  #hasFitOnce = false;
  /** A framing request that waits for a rendered viewport; `focus` ones also run in the list. */
  #pendingFraming?: { readonly run: () => void; readonly focus: boolean };
  #hasConnectedLayoutBaseline = false;
  #layoutLimitAnnouncementPending = false;
  #pendingAutoLayoutLoad?: Promise<void>;
  #autoLayoutFailed = false;
  readonly #companionCallbacks = new Set<(snapshot: FlowStructureSnapshot) => void>();

  constructor(
    private readonly host: FlowLayoutCoordinatorHost,
    readonly autoPositions: Map<string, { x: number; y: number }>,
    private readonly camera: FlowViewport,
    private readonly model: FlowModelIndex,
    private readonly source: FlowSourceBridge,
    private readonly hooks: FlowLayoutCoordinatorHooks,
  ) {
    this.resizeObserver = new OwnedResizeObserver(host, (entries) => this.onNodesResized(entries));
  }

  preloadAutoLayout(): void {
    if (autoLayoutFn || this.#pendingAutoLayoutLoad || this.hooks.hasSource() || !this.model.hasUnpositionedNodes) return;
    const work = loadFlowAutoLayout().then(
      () => {
        if (this.#pendingAutoLayoutLoad === work) this.#pendingAutoLayoutLoad = undefined;
        this.#autoLayoutFailed = false;
        if (this.host.isConnected && !this.hooks.hasSource() && this.model.hasUnpositionedNodes) {
          this.scheduleLayoutPass();
        }
      },
      () => {
        if (this.#pendingAutoLayoutLoad === work) this.#pendingAutoLayoutLoad = undefined;
        if (this.#autoLayoutFailed) return;
        // Frame the canvas with the positions it has. That layout pass is also the next attempt.
        this.#autoLayoutFailed = true;
        this.scheduleLayoutPass();
      },
    );
    this.#pendingAutoLayoutLoad = work;
    trackLazyChildLoad(this.host, work);
  }

  /** Whether nodes stay unplaced because the layout code could not be loaded; each layout pass tries again. */
  get autoLayoutFailed(): boolean {
    return this.#autoLayoutFailed && !this.hooks.hasSource() && this.model.hasUnpositionedNodes;
  }

  get hasCompanions(): boolean {
    return this.#companionCallbacks.size > 0;
  }

  get hasPendingFraming(): boolean {
    return this.#pendingFraming !== undefined;
  }

  withFallbackSizes<T>(read: () => T): T {
    this.#fallbackPassDepth += 1;
    try {
      return read();
    } finally {
      if (--this.#fallbackPassDepth === 0) this.#fallbackSizes.clear();
    }
  }

  clearFallbackSizes(): void {
    this.#fallbackSizes.clear();
  }

  /** A newer view replaces a framing that waits, and with it the first automatic fit. */
  clearPendingFraming(): void {
    if (this.#pendingFraming) this.#hasFitOnce = true;
    this.#pendingFraming = undefined;
  }

  clearAutoPositionsForUnpositioned(): void {
    this.#arrangedInputs = this.#layoutInputs();
    for (const node of this.hooks.modelNodes()) {
      if (!node.position) this.autoPositions.delete(node.id);
    }
  }

  resetSourceCaches(): void {
    this.autoPositions.clear();
    this.measuredSizes.clear();
    this.renderResolved = undefined;
    this.companionStructure = undefined;
  }

  releaseOwnerState(): void {
    this.#hasConnectedLayoutBaseline = false;
    this.#layoutLimitAnnouncementPending = false;
  }

  disconnect(): void {
    this.resizeObserver.clear();
    this.observedNodeEls.clear();
    for (const frame of ['geometryRaf', 'layoutRaf', 'companionRaf'] as const) {
      const request = this[frame];
      if (request == null) continue;
      request.owner.cancelAnimationFrame(request.handle);
      this[frame] = null;
    }
    this.#pendingFraming = undefined;
  }

  /** `released` is the element a removal belongs to: switching presentation can mount a node's new
   *  wrapper before its old one is removed. */
  bindNodeWrapper(id: string, element: Element | undefined, released?: Element): void {
    const previous = this.nodeWrappers.get(id);
    if (!element && released && previous !== released) return;
    if (previous && previous !== element) {
      this.resizeObserver.unobserve(previous);
      this.observedNodeEls.delete(previous);
      this.nodeWrappers.delete(id);
      this.#fallbackSizes.delete(previous);
    }
    if (element) {
      this.nodeWrappers.set(id, element as HTMLElement);
      this.#observeNodeWrapper(element);
    }
  }

  observeNodeWrappers(): void {
    for (const el of this.nodeWrappers.values()) this.#observeNodeWrapper(el);
  }

  #observeNodeWrapper(el: Element): void {
    if (this.observedNodeEls.has(el)) return;
    this.observedNodeEls.add(el);
    this.resizeObserver.observe(el);
  }

  pruneNodeCaches(): void {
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

  computeNodeSize(id: string): { width: number; height: number } {
    const measured = this.measuredSizes.get(id);
    if (measured) return measured;
    const ownerWindow = this.host.ownerDocument?.defaultView;
    const host = this.nodeWrappers.get(id) ?? this.host;
    const cached = this.#fallbackPassDepth ? this.#fallbackSizes.get(host) : undefined;
    if (cached) return cached;
    const computed = ownerWindow?.getComputedStyle(host);
    // Resolve live rem/em once per host and pass. Ownerless SSR has no viewport to fit.
    const options = { host };
    const customWidth = resolveCssTokenLength(
      computed?.getPropertyValue('--lr-flow-canvas-node-fallback-inline-size').trim(),
      options,
    );
    const customHeight = resolveCssTokenLength(
      computed?.getPropertyValue('--lr-flow-canvas-node-fallback-block-size').trim(),
      options,
    );
    const width =
      customWidth ??
      (resolveCssTokenLength(computed?.getPropertyValue('--lr-size-10rem').trim() || '10rem', options) ?? 0) +
        (resolveCssTokenLength(computed?.getPropertyValue('--lr-size-1rem').trim() || '1rem', options) ?? 0);
    const height =
      customHeight ??
      resolveCssTokenLength(computed?.getPropertyValue('--lr-size-4rem').trim() || '4rem', options) ??
      0;
    const size = { width, height };
    if (this.#fallbackPassDepth) this.#fallbackSizes.set(host, size);
    return size;
  }

  computeResolvedNode(node: FlowNode): ResolvedFlowNode {
    const pos = this.model.nodePosition(node);
    const size = this.hooks.nodeSize(node.id);
    return { node, x: pos.x, y: pos.y, width: size.width, height: size.height };
  }

  /** Whether new nodes still have to render or to get their places from the automatic layout. */
  get #placingNodes(): boolean {
    if (this.hooks.hasSource()) return false;
    if (this.host.isUpdatePending && this.#layoutInputs().some((input, index) => input !== this.#arrangedInputs[index])) return true;
    return this.model.hasUnpositionedNodes && (this.layoutRaf != null || (!autoLayoutFn && !this.#autoLayoutFailed));
  }

  #arrangedInputs: readonly unknown[] = [];

  #layoutInputs(): readonly unknown[] {
    const { hooks } = this;
    return [hooks.modelNodes(), hooks.modelEdges(), this.host.orientation, hooks.safeLayerGap(), hooks.safeNodeGap()];
  }

  flushFraming(): void {
    const pending = this.#pendingFraming;
    if (!pending || this.#placingNodes) return;
    // On the canvas a layout pass that is due measures the nodes first.
    if (this.hooks.listShown()
      ? !pending.focus
      : this.layoutRaf != null || !this.camera.sized || (this.hooks.hasSource() && !this.source.acceptedScene)) return;
    this.#pendingFraming = undefined;
    pending.run();
  }

  flushLayoutAnnouncement(): void {
    if (!this.#layoutLimitAnnouncementPending) return;
    this.#layoutLimitAnnouncementPending = false;
    if (this.host.isConnected && this.hooks.getLayoutTruncated()) {
      this.hooks.announceLayoutLimit();
    }
  }

  onNodesResized(entries: ResizeObserverEntry[]): void {
    const changedIds: string[] = [];
    if (!this.hooks.hasSource() && !this.#hasFitOnce && this.camera.sized) this.scheduleLayoutPass();
    for (const entry of entries) {
      if (entry.target === this.camera.surface) {
        if (this.hooks.hasSource() || this.#hasFitOnce) this.flushFraming();
        if (this.hooks.hasSource()) this.source.requestScene();
        if (!this.model.visibleFor(this.camera.surface)) this.scheduleGeometryRefresh();
        this.scheduleCompanionNotify(false);
        continue;
      }
      // List rows are not world cards; the canvas measures its own cards when it is shown again.
      if (this.hooks.listShown()) continue;
      if ((entry.target as HTMLElement).checkVisibility?.({ contentVisibilityAuto: true }) === false) continue;
      const id = (entry.target as HTMLElement).dataset['nodeId'];
      if (!id) continue;
      const box = entry.borderBoxSize?.[0];
      const width = box ? box.inlineSize : entry.contentRect.width;
      const height = box ? box.blockSize : entry.contentRect.height;
      const prev = this.measuredSizes.get(id);
      // The layout pass measured whole pixels, so its size and this one can differ by the rounding.
      if (!prev || Math.abs(prev.width - width) > 0.5 || Math.abs(prev.height - height) > 0.5) {
        this.measuredSizes.set(id, { width, height });
        (entry.target as HTMLElement).style.containIntrinsicSize = `auto ${width}px auto ${height}px`;
        changedIds.push(id);
      }
    }
    if (changedIds.length > 0) {
      if (
        !this.model.hasUnpositionedNodes &&
        this.renderResolved &&
        this.model.nodeViewportIndex &&
        this.model.edgeViewportIndex
      ) {
        const edges = new Set<string>();
        for (const id of changedIds) {
          const node = this.model.nodesById.get(id);
          if (!node) continue;
          const resolved = this.hooks.resolvedNode(node);
          this.renderResolved.set(id, resolved);
          this.model.nodeViewportIndex.update(node, flowNodeBounds(resolved));
          for (const edge of this.model.nodeIncidentEdges.get(id) ?? []) edges.add(edge);
        }
        for (const id of edges) {
          const edge = this.model.edgesById.get(id);
          const bounds = edge && flowEdgeBounds(edge, this.renderResolved);
          if (edge && bounds) this.model.edgeViewportIndex.update(edge, bounds);
        }
        this.scheduleGeometryRefresh();
      } else {
        this.scheduleLayoutPass();
      }
      this.scheduleCompanionNotify();
    }
  }

  scheduleGeometryRefresh(): void {
    // A pending layout pass selects the visible items again itself.
    if (!this.host.isConnected || this.geometryRaf != null || this.layoutRaf != null) return;
    this.geometryRaf = this.hooks.requestOwnerAnimationFrame(() => {
      this.geometryRaf = null;
      if (this.host.isConnected && this.layoutRaf == null) this.hooks.onViewportRevision();
    });
  }

  measureNodeWrappers(): void {
    const wrappers = [...this.nodeWrappers.values()];
    const visibility = wrappers.map((wrapper) => wrapper.style.contentVisibility);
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
        if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
          measured.push([wrapper, id, width, height]);
        }
      }
      for (const [wrapper, id, width, height] of measured) {
        this.measuredSizes.set(id, { width, height });
        wrapper.style.containIntrinsicSize = `auto ${width}px auto ${height}px`;
      }
    } finally {
      wrappers.forEach((wrapper, index) => {
        wrapper.style.contentVisibility = visibility[index]!;
      });
    }
  }

  scheduleLayoutPass(): void {
    if (this.hooks.hasSource()) {
      this.scheduleGeometryRefresh();
      return;
    }
    if (!this.host.isConnected || this.layoutRaf != null) return;
    this.layoutRaf = this.hooks.requestOwnerAnimationFrame(() => {
      this.layoutRaf = null;
      if (!this.host.isConnected) return;
      if (!this.hooks.listShown()) this.measureNodeWrappers();
      if (!this.#runAutoLayoutIfNeeded()) return;
      this.hooks.onViewportRevision();
      this.host.requestUpdate();
      this.flushFraming();
      if (!this.#hasFitOnce) this.#hasFitOnce = this.applyFit(DEFAULT_FIT_PADDING, true) && !this.#autoLayoutFailed;
    });
  }

  setLayoutTruncated(truncated: boolean): void {
    const previous = this.hooks.getLayoutTruncated();
    this.hooks.setLayoutTruncated(truncated);
    if (!truncated) this.#layoutLimitAnnouncementPending = false;
    if (!this.host.isConnected || this.hooks.modelNodes().length === 0) return;
    if (!this.#hasConnectedLayoutBaseline) {
      this.#hasConnectedLayoutBaseline = true;
      return;
    }
    if (!previous && truncated) this.#layoutLimitAnnouncementPending = true;
  }

  #runAutoLayoutIfNeeded(): boolean {
    return this.withFallbackSizes(() => {
      if (this.hooks.hasSource()) return true;
      this.#fallbackSizes.clear();
      this.model.ensure();
      if (!this.model.hasUnpositionedNodes) {
        this.setLayoutTruncated(false);
        return true;
      }
      const layout = autoLayoutFn;
      if (!layout) {
        this.preloadAutoLayout();
        return this.#autoLayoutFailed;
      }
      const result = layout({
        nodes: this.hooks.modelNodes(),
        nodeIds: this.model.nodesById,
        edges: this.hooks.modelEdges(),
        orientation: this.host.orientation,
        nodeGap: this.hooks.safeNodeGap(),
        layerGap: this.hooks.safeLayerGap(),
        sizeOf: (id) => this.hooks.nodeSize(id),
      });
      for (const [id, point] of result.positions) this.autoPositions.set(id, Object.freeze(point));
      this.model.rovingCache = undefined;
      this.setLayoutTruncated(result.truncated);
      if (result.positions.size) {
        // fromEntries creates an own data property even for a node named __proto__.
        const positions = Object.fromEntries(result.positions);
        this.hooks.emitLayoutChange(positions, result.truncated);
      }
      return true;
    });
  }

  fit(options?: { padding?: number | undefined }): void {
    if (this.host.readonly) return;
    this.#pendingFraming = undefined;
    if (!this.camera.sized || this.#placingNodes) {
      this.#pendingFraming = { run: () => this.fit(options), focus: false };
      return;
    }
    if (this.applyFit(options?.padding)) this.#hasFitOnce = true;
  }

  /** The world extent of every node, or the source's own; `undefined` while there is none. */
  contentBounds(): FitBounds | undefined {
    return this.withFallbackSizes(() => {
      const world = this.hooks.hasSource() ? this.source.world : undefined;
      const nodes = this.hooks.modelNodes();
      if (this.hooks.hasSource() ? !world : !nodes.length) return undefined;
      let minX = world?.x ?? Infinity;
      let minY = world?.y ?? Infinity;
      let maxX = world ? minX + world.width : -Infinity;
      let maxY = world ? minY + world.height : -Infinity;
      if (!world) {
        for (const node of nodes) {
          const resolved = this.hooks.resolvedNode(node);
          minX = Math.min(minX, resolved.x);
          minY = Math.min(minY, resolved.y);
          maxX = Math.max(maxX, resolved.x + resolved.width);
          maxY = Math.max(maxY, resolved.y + resolved.height);
        }
      }
      return { minX, minY, maxX, maxY };
    });
  }

  /** `initial` applies `initialMinZoom`; a graph too long for it then starts at its first layer. */
  applyFit(requestedPadding = DEFAULT_FIT_PADDING, initial = false): boolean {
    return this.withFallbackSizes(() => {
      this.#fallbackSizes.clear();
      const rect = this.camera.measure();
      if (!rect?.width || !rect.height) return false;
      const content = this.contentBounds();
      if (!content) return false;
      const bounds = this.hooks.zoomBounds();
      const least = initial ? this.hooks.initialMinZoom() : bounds.min;
      const padding = finiteRange(requestedPadding, DEFAULT_FIT_PADDING, 0);
      const { x, y, zoom } = fitTransform(
        content,
        rect,
        padding,
        { min: least, max: bounds.max },
        { minimumAvailableSize: 0, invalidZoomFallback: 1, centerWithMinimumExtent: true },
      );
      const horizontal = this.host.orientation === 'horizontal';
      const extent = horizontal ? content.maxX - content.minX : content.maxY - content.minY;
      const overflows = least > bounds.min && extent * zoom > (horizontal ? rect.width : rect.height) - padding * 2;
      this.camera.frame(
        overflows && horizontal ? padding - content.minX * zoom : x,
        overflows && !horizontal ? padding - content.minY * zoom : y,
        zoom,
      );
      return true;
    });
  }

  focusNode(id: string, options?: FlowFocusNodeOptions): void {
    const reveal = options?.reveal === true;
    if (this.host.readonly && !reveal) return;
    const node = this.model.nodeOf(id);
    if (!node && (!this.hooks.hasSource() || this.source.acceptedScene)) return;
    if (!reveal) this.#pendingFraming = undefined;
    const listShown = this.hooks.listShown();
    const rect = this.camera.measure();
    if (this.#placingNodes || (!listShown && (!rect?.width || !rect.height))) {
      this.#pendingFraming = { run: () => this.focusNode(id, options), focus: true };
      return;
    }
    if (!node) return;
    if (reveal || listShown || !rect) {
      this.hooks.onFocusNode(id);
      return;
    }
    this.#hasFitOnce = true;
    const resolved = this.hooks.resolvedNode(node);
    const viewW = rect.width;
    const viewH = rect.height;
    const zoom = options?.zoom != null ? this.camera.clampZoom(options.zoom) : this.camera.zoom;
    // Under RTL a node is placed from the world's inline start (its right edge).
    const centerX = resolved.x + resolved.width / 2;
    this.camera.frame(
      viewW / 2 - centerX * zoom,
      viewH / 2 - (resolved.y + resolved.height / 2) * zoom,
      zoom,
    );
    this.hooks.onFocusNode(id);
  }

  registerCompanion(cb: (snapshot: FlowStructureSnapshot) => void): () => void {
    this.#companionCallbacks.add(cb);
    this.scheduleCompanionNotify();
    return () => {
      this.#companionCallbacks.delete(cb);
    };
  }

  scheduleCompanionNotify(structural = true): void {
    if (structural) this.companionStructure = undefined;
    if (!this.host.isConnected || this.companionRaf != null || this.#companionCallbacks.size === 0) return;
    const request = this.hooks.requestOwnerAnimationFrame(() => {
      if (this.companionRaf !== request) return;
      this.companionRaf = null;
      if (!this.host.isConnected || this.host.ownerDocument.defaultView !== request?.owner) return;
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

  buildSnapshot(): FlowStructureSnapshot {
    return this.withFallbackSizes(() => {
      this.#fallbackSizes.clear();
      const rect = this.camera.measure();
      const bounds = this.hooks.zoomBounds();
      this.companionStructure ??= {
        nodes: Object.freeze(
          this.hooks.modelNodes().map((n) => {
            const resolved = this.renderResolved?.get(n.id) ?? this.hooks.resolvedNode(n);
            const decoration = this.hooks.decorationOf(n.id);
            return Object.freeze({
              id: n.id,
              x: resolved.x,
              y: resolved.y,
              width: resolved.width,
              height: resolved.height,
              status: decoration?.status,
              ...(decoration?.statusVariant ? { statusVariant: decoration.statusVariant } : {}),
            });
          }),
        ),
        edges: Object.freeze(
          this.hooks.modelEdges().map((e) =>
            Object.freeze({
              id: e.id,
              source: e.source,
              target: e.target,
              status: this.hooks.decorationOf(e.id)?.status,
            }),
          ),
        ),
      };
      return Object.freeze({
        ...this.companionStructure,
        ...(this.hooks.hasSource() && this.source.world && this.source.acceptedScene
          ? {
              source: Object.freeze({
                coverage: this.source.acceptedScene.coverage,
                total: this.source.acceptedScene.total,
                worldBounds: this.source.world,
                overview: this.source.overview,
              }),
            }
          : {}),
        viewport: Object.freeze({
          x: this.camera.panX,
          y: this.camera.panY,
          zoom: this.camera.zoom,
          width: rect?.width ?? 0,
          height: rect?.height ?? 0,
          minZoom: bounds.min,
          maxZoom: bounds.max,
        }),
        locked: this.host.readonly,
        orientation: this.host.orientation,
        layerGap: this.hooks.safeLayerGap(),
        nodeGap: this.hooks.safeNodeGap(),
      });
    });
  }

  buildDragEdgeRefs(nodeId: string): DragEdgeRef[] {
    const refs: DragEdgeRef[] = [];
    this.model.ensure();
    return this.withFallbackSizes(() => {
      for (const edgeId of this.model.nodeIncidentEdges.get(nodeId) ?? []) {
        const edge = this.model.edgesById.get(edgeId);
        const sourceNode = edge && this.model.nodesById.get(edge.source);
        const targetNode = edge && this.model.nodesById.get(edge.target);
        if (!edge || !sourceNode || !targetNode) continue;
        const group = this.edgeWrappers.get(edgeId);
        refs.push({
          edge,
          sourceResolved: this.hooks.resolvedNode(sourceNode),
          targetResolved: this.hooks.resolvedNode(targetNode),
          pathEl: (group?.querySelector('[part="edge"]') as SVGPathElement | null) ?? null,
          labelEl: group?.querySelector('[part="edge-label"]') ?? null,
        });
      }
      return refs;
    });
  }
}
