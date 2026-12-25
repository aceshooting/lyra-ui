import { OwnedFrame } from '../../../internal/owned-timer.js';
import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { isHandledOrComposingKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import type { admitGraphNodeRenderer, LyraGraphNodeMesh, LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail } from './graph-node-renderer.js';
import { yieldViewerTask } from '../../../internal/resource-loader.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-visibility.js';
import { observeAncestorFences } from '../../../internal/engine-admission.js';
import {
  Engine3dSelection,
  engine3dFallbackNotice,
  type Engine3dFallbackDetail,
  type Engine3dFallbackReason,
} from '../../../internal/engine-3d.js';
import { GraphEngineAdapter, type GraphComponentEngine } from './graph-engine-adapter.js';
import type { GraphEngineColumns } from './graph-engine-columns.js';
import {
  createSpatialControllerOptions,
  graphEngineColumnScene,
  type GraphEngineColumnScene,
  type GraphSpatialOptions,
} from './graph-spatial-columns.js';
import { graphWebglCamera, graphWebglData } from './graph-webgl-engine.js';
import { html, nothing, type TemplateResult } from 'lit';
import { finiteRange } from '../../../internal/numbers.js';
import { getOwnDataDescriptor } from '../../../internal/data-descriptors.js';
import { nextId } from '../../../internal/a11y.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import {
  graphLinkIdentity,
  ownGraphText,
  type LyraGraphCamera,
  type LyraGraphCommunity,
  type LyraGraphEdge,
  type LyraGraphNode,
  type LyraGraphPosition,
  type LyraGraphView,
  type NormalizedGraphModel,
} from './graph-model.js';
import { graphCurvePoint, normalizeGraphCurvature } from './graph-curvature.js';
import { normalizeGraphCamera, spatialNodePosition, graphPositionValue } from './graph-spatial-model.js';
import {
  fittedGraphCamera,
  panGraphCamera,
  projectSpatialPoint,
  selectedIds,
  spatialCanvasAllocation,
  spatialSurfacePoint,
  type GraphBuiltin3dFrame,
  type GraphBuiltin3dPaint,
  type SpatialHit,
  type SpatialViewport,
  type SpatialWorldNode,
} from './graph-spatial-camera.js';
import type { GraphBuiltin3dEngine } from './graph-builtin-3d-engine.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { makeScrollRegionFocusable, type ScrollRegionHandle } from '../../../internal/scroll-region.js';
import { wheelZoomDelta, wheelZoomFactor } from '../../../internal/wheel-zoom.js';

function isNodeRendererError(error: unknown): error is Error & {
  readonly reason: LyraGraphNodeRenderErrorDetail['reason'];
  readonly nodeId?: string;
} {
  if (!(error instanceof Error) || error.name !== 'GraphNodeRendererError') return false;
  const reason = (error as { reason?: unknown }).reason;
  return reason === 'callback' || reason === 'invalid' || reason === 'budget';
}

/** The scheduler's pending promise retains only cancellation authority, never a graph scene. */
function yieldGraphNodeRendererTask(view: Window | null, signal: AbortSignal): Promise<void> {
  return yieldViewerTask(view, () => !signal.aborted);
}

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

export type { GraphSpatialOptions } from './graph-spatial-columns.js';

type ListItem = { readonly kind: 'node'; readonly node: LyraGraphNode } |
  { readonly kind: 'link'; readonly edge: LyraGraphEdge } |
  { readonly kind: 'community'; readonly community: LyraGraphCommunity };
const PAGE_SIZE = 200;
const ORBIT_STEP = Math.PI / 18;

/** Owns only the opt-in spatial/list branches. It never starts a force simulation or binds d3. */
export class GraphSpatialController {
  private readonly selection = new Engine3dSelection(true);
  private adapter: GraphEngineAdapter;
  private engine?: GraphComponentEngine;
  #meshKey?: object;
  #meshRenderer: unknown;
  #meshEpoch = 0;
  #meshPending = false;
  #meshAbort?: AbortController;
  #meshTask?: Promise<void>;
  #meshNext?: () => Promise<void> | undefined;
  private meshes?: readonly (LyraGraphNodeMesh | null)[];
  #meshAppliedEngine?: GraphComponentEngine;
  #meshFailed = false;
  private meshUnavailable = false;
  #glowEngine?: GraphComponentEngine;
  #glowRequested?: boolean;
  #glowEpoch = 0;
  private glowUnavailable = false;
  #customNoticeShown = false;
  #glowNoticeShown = false;
  #noticeMounted = false;
  #stopDpr?: () => void;
  /** A fit() requested while the companion still holds stale data (or is still loading); applied
   *  right after the current scene is pushed. */
  #pendingEngineFit?: { readonly padding: number | undefined };
  #engineSurface?: HTMLElement;
  #observedSurface?: HTMLElement;
  #enginePending = false;
  private engineEpoch = 0;
  #engineRevision = 0;
  #engineDataKey?: object;
  #enginePaintKey?: object;
  #engineStyleKey = '';
  #engineSizeKey = '';
  #stateInputs?: readonly unknown[];
  #edgeRowsKey?: object;
  private edgeRows = new Map<string, number>();
  private preference?: string;
  private fallback?: Engine3dFallbackDetail;
  #pendingFallbacks: { detail: Engine3dFallbackDetail; epoch: number }[] = [];
  private columns?: GraphEngineColumns;
  #columnScene?: GraphEngineColumnScene;
  #rgbaCache = new Map<string, readonly [number, number, number, number]>();
  private world: SpatialWorldNode[] = [];
  private edges: readonly LyraGraphEdge[] = [];
  private items: ListItem[] = [];
  #communityCounts = new Map<string, number>();
  #worldById = new Map<string, SpatialWorldNode>();
  #nodeIndexById = new Map<string, number>();
  private source?: NormalizedGraphModel;
  private hiddenTypes?: readonly string[];
  #authoredCamera?: LyraGraphCamera;
  private currentCamera: LyraGraphCamera = normalizeGraphCamera(undefined, { yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } });
  private fittedDistance = 500;
  #cameraInitialized = false;
  #pendingInitialFit = false;
  private canvas?: HTMLCanvasElement;
  private context?: CanvasRenderingContext2D;
  private builtin?: GraphBuiltin3dEngine;
  #builtinCtor?: typeof GraphBuiltin3dEngine;
  #builtinLoad?: Promise<void>;
  #builtinEpoch = 0;
  private readonly hoverFrame: OwnedFrame;
  private pendingHover?: { x: number; y: number };

  private paint?: GraphBuiltin3dPaint;
  private resize?: ResizeObserver;
  private intersection?: IntersectionObserver;
  #releaseFences?: () => void;
  private visible = true;
  /** False between observing a surface and its first intersection report. */
  #visibilityReported = true;
  private readonly frame: OwnedFrame;
  #notifyCamera = false;
  #contextFailed = false;
  private page = 0;
  #focusAfterViewChange = false;
  private hover?: SpatialHit;
  private gesture?: { readonly id: number; readonly startX: number; readonly startY: number; x: number; y: number; moved: boolean; readonly pan: boolean };
  #lastKeyActivation?: { readonly id: string; readonly time: number };
  readonly #instructionsId = nextId('graph-spatial-instructions');
  /** Text groups around the surface, each a keyboard scroll stop only while it overflows. */
  readonly #noteRegions = new Map<HTMLElement, ScrollRegionHandle>();

  constructor(private readonly host: GraphSpatialHost, private readonly options: GraphSpatialOptions) {
    this.adapter = new GraphEngineAdapter(options.engineServices);
    this.frame = new OwnedFrame(host);
    this.hoverFrame = new OwnedFrame(host);
  }

  static readonly createOptions = createSpatialControllerOptions;

  pendingLoad(): Promise<void> | undefined {
    return this.host.view === '3d' && this.selection.renderer !== 'webgl' ? this.#builtinLoad : undefined;
  }

  #ensureBuiltinEngine(): void {
    if (this.#builtinCtor || this.#builtinLoad || !this.host.isConnected || this.host.view !== '3d' || this.selection.renderer === 'webgl') {
      return;
    }
    const epoch = ++this.#builtinEpoch;
    const pending = import('./graph-builtin-3d-engine.js').then(({ GraphBuiltin3dEngine }) => {
      this.#builtinCtor = GraphBuiltin3dEngine;
      if (epoch !== this.#builtinEpoch || !this.host.isConnected || this.host.view !== '3d' || this.selection.renderer === 'webgl') return;
      if (this.canvas && this.context && !this.builtin) {
        this.builtin = new GraphBuiltin3dEngine(this.canvas, this.context);
        this.schedule();
      }
    }).finally(() => {
      if (this.#builtinLoad === pending) this.#builtinLoad = undefined;
    });
    this.#builtinLoad = pending;
  }

  private get itemCount(): number { return this.#columnScene?.itemCount ?? this.items.length; }
  #columnItem(index: number): ListItem | undefined {
    const item = this.#columnScene?.item(index); if (!item) return undefined;
    if (item.kind === 'node') return { kind: 'node', node: { id: item.id, label: item.label, type: this.columns?.columns.category ? this.columns.columns.categories?.[this.columns.columns.category[item.row]!] : undefined } };
    return { kind: 'link', edge: { id: `column-edge-${item.row}`, source: item.source, target: item.target } };
  }
  #pageItems(): ListItem[] {
    if (!this.#columnScene) return this.items.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE);
    const result: ListItem[] = []; for (let i = this.page * PAGE_SIZE; i < Math.min(this.itemCount, (this.page + 1) * PAGE_SIZE); i++) { const item = this.#columnItem(i); if (item) result.push(item); } return result;
  }
  #engineHit(index: number | null): SpatialHit | undefined {
    if (this.#engineDataKey !== (this.#columnScene ?? this.world) || index === null || !Number.isInteger(index) || index < 0) return undefined;
    if (this.#columnScene) { const item = this.#columnItem(index); return item?.kind === 'node' ? { kind: 'node', id: item.node.id, node: item.node } : item?.kind === 'link' ? { kind: 'link', id: graphLinkIdentity(item.edge), edge: item.edge } : undefined; }
    const node = this.world[index]?.node; if (node) return { kind: 'node', id: node.id, node };
    const edge = this.edges[index - this.world.length]; return edge ? { kind: 'link', id: graphLinkIdentity(edge), edge } : undefined;
  }
  private snapshotEnginePositions(engine = this.engine): void {
    if (!engine || this.#columnScene || this.#engineDataKey !== this.world) return;
    const world = this.world, epoch = this.engineEpoch;
    try {
      for (let row = 0; row < world.length; row++) {
        // Accept only own finite coordinates and clamp like authored positions. Retain the last
        // point otherwise.
        const position = graphPositionValue(engine.positionOf?.(row));
        if (epoch !== this.engineEpoch || world !== this.world) return;
        if (!position) continue;
        const entry = { ...world[row]!, position };
        if (epoch !== this.engineEpoch || world !== this.world) return;
        world[row] = entry; this.#worldById.set(entry.node.id, entry);
      }
    } catch { /* Keep the last known positions when a retiring renderer cannot supply them. */ }
    this.builtin?.invalidate();
  }
  retryEngine(): void { this.closeEngine(); this.selection.prefer(this.preference); this.fallback = undefined; this.#contextFailed = false; this.options.repaint(); }
  private closeEngine(): void {
    const engine = this.engine;
    this.engineEpoch++; this.#enginePending = false; this.engine = undefined;
    this.snapshotEnginePositions(engine);
    this.#meshAbort?.abort(); this.#meshAbort = undefined; this.#meshNext = undefined;
    this.#meshEpoch++; if (this.#meshPending || this.meshUnavailable) { this.#meshPending = false; this.#meshKey = undefined; this.meshUnavailable = false; }
    this.#meshAppliedEngine = undefined; this.#glowEpoch++; this.#glowEngine = undefined; this.#glowRequested = undefined; this.glowUnavailable = false;
    this.#releaseFences?.(); this.#releaseFences = undefined;
    this.#engineDataKey = this.#enginePaintKey = undefined; this.#engineStyleKey = this.#engineSizeKey = ''; this.#stateInputs = undefined; this.#edgeRowsKey = undefined; this.adapter.close();
  }
  #engineOperation(engine: GraphComponentEngine, operation: (current: () => boolean) => void): boolean {
    const epoch = this.engineEpoch, ownerDocument = this.host.ownerDocument;
    const view = this.host.view, preference = this.host.engine;
    const current = () => this.engine === engine && this.engineEpoch === epoch &&
      this.host.ownerDocument === ownerDocument && this.host.isConnected && this.host.view === view && this.host.engine === preference;
    try { operation(current); }
    catch {
      if (current()) { this.#engineError(); this.options.repaint(); }
      return false;
    }
    return current();
  }
  /**
   * During context loss only restoration may drive the companion. The builtin renderer owns the
   * surface.
   */
  get #activeEngine(): GraphComponentEngine | undefined {
    return this.selection.renderer === 'webgl' ? this.engine : undefined;
  }
  /** A retained engine failure must not demote the active builtin renderer to the list. */
  #engineError(): void {
    if (this.selection.renderer !== 'webgl') { this.#closeRetainedEngine(); return; }
    this.closeEngine();
    this.#failEngine('error');
  }
  /**
   * Release the unrestorable engine without losing the builtin renderer's pending fallback
   * notice.
   */
  #closeRetainedEngine(): void {
    const owed = this.#pendingFallbacks.filter((entry) => entry.epoch === this.engineEpoch);
    this.closeEngine();
    this.#pendingFallbacks = owed.map(({ detail }) => ({ detail, epoch: this.engineEpoch }));
  }
  #failEngine(reason: Engine3dFallbackReason): void {
    this.snapshotEnginePositions();
    const detail = this.selection.fail(reason); if (!detail) return;
    this.fallback = detail; this.#setHover(undefined);
    // A fit still waiting on the companion's data is owed to the renderer that replaces it.
    const queued = this.#pendingEngineFit;
    if (queued) { this.#pendingEngineFit = undefined; this.fit(queued.padding); }
    this.#pendingFallbacks.push({ detail, epoch: this.engineEpoch });
    this.options.afterUpdate(() => {
      const pending = this.#pendingFallbacks; this.#pendingFallbacks = [];
      for (const entry of pending) { if (!this.host.isConnected || entry.epoch !== this.engineEpoch) continue; this.options.engineFallback?.(entry.detail); }
      if (this.host.isConnected) this.options.repaint();
    }, 'graph-engine-fallback');
  }
  #ensureEngine(): void {
    const surface = this.#engineSurface;
    if (!surface || this.engine || this.#enginePending || !this.host.isConnected || this.host.view !== '3d' || this.selection.renderer !== 'webgl') return;
    if (!this.visible || !isAccessibilityVisible(surface)) {
      const view = this.host.ownerDocument.defaultView;
      if (!this.#releaseFences && view?.MutationObserver) {
        const epoch = this.engineEpoch;
        // Observe only the pending surface's composed author fences, never a document subtree.
        this.#releaseFences = observeAncestorFences(surface, () => {
          if (epoch !== this.engineEpoch || this.#engineSurface !== surface || !this.host.isConnected) return;
          if (!view.IntersectionObserver) this.visible = surface.clientWidth > 0 && surface.clientHeight > 0;
          this.#ensureEngine();
        });
      }
      return;
    }
    this.#releaseFences?.(); this.#releaseFences = undefined;
    this.#enginePending = true;
    const epoch = ++this.engineEpoch, ownerDocument = this.host.ownerDocument, preference = this.host.engine;
    const current = () => epoch === this.engineEpoch && this.#engineSurface === surface &&
      this.host.ownerDocument === ownerDocument && this.host.isConnected &&
      this.host.view === '3d' && this.host.engine === preference;
    this.options.afterUpdate(() => this.options.repaint(), 'graph-engine-loading');
    void this.adapter.open({ preference: this.preference, eligible: !this.options.sourceMode?.(), visible: this.visible, needsThree: this.host.nodeRenderer != null || this.host.glow === true, container: surface,
      host: {
        hover: (item) => { if (current() && this.selection.renderer === 'webgl') this.#setHover(this.#engineHit(item)); },
        pick: (item, modifiers) => {
          if (!current() || this.selection.renderer !== 'webgl') return;
          const hit = this.#engineHit(item); if (!hit) return;
          if (modifiers.double && hit.kind === 'node') { this.options.expand(hit.id); return; }
          const Mouse = this.host.ownerDocument.defaultView?.MouseEvent; if (Mouse) this.options.activate(hit, new Mouse('click', { ctrlKey: modifiers.ctrl, shiftKey: modifiers.shift }));
        },
        camera: (value) => { if (!current() || this.selection.renderer !== 'webgl') return; this.currentCamera = graphWebglCamera(value, this.currentCamera); this.#notifyCamera = true; this.schedule(); },
        lost: (reason) => {
          if (!current()) return;
          if (reason === 'error') this.#engineError();
          else if (this.selection.renderer === 'webgl') this.#failEngine(reason);
        },
        restored: () => {
          if (!current() || !this.selection.restore()) return;
          this.fallback = undefined; this.#enginePaintKey = undefined;
          // Camera changes made while the builtin renderer stood in never reached this engine.
          const engine = this.engine;
          if (engine && !this.#engineOperation(engine, () => engine.setCamera(this.currentCamera))) return;
          this.options.repaint(); this.schedule();
        },
      }, failure: (reason) => { if (current()) this.#failEngine(reason); },
    }).then((engine) => {
      if (!current()) return;
      this.#enginePending = false; this.engine = engine ?? undefined;
      if (engine) { this.observeMountedEligibility(surface); const canvas = surface.querySelector('canvas:not([data-graph-labels])'); canvas?.setAttribute('aria-hidden', 'true'); this.#drawEngine(true); }
      this.options.repaint();
    }).catch(() => {
      if (!current()) return;
      this.closeEngine();
      this.#failEngine('error');
      this.options.repaint();
    });
  }
  #spatialEligible(): boolean {
    const surface = this.#engineSurface;
    return this.visible && this.host.isConnected && this.host.view === '3d' && !!surface &&
      isAccessibilityVisible(surface) && surface.clientWidth > 0 && surface.clientHeight > 0;
  }

  private syncVisibility(): void {
    const engine = this.#activeEngine; if (!engine) return;
    if (!this.#spatialEligible()) {
      if (this.#meshPending) { this.#meshAbort?.abort(); this.#meshAbort = undefined; this.#meshNext = undefined; this.#meshEpoch++; this.#meshPending = false; this.#meshKey = undefined; }
      try {
        // Preserve real dimensions during context loss or pending visibility observation.
        // Restoration needs the surface allocation, not a hidden 1x1 buffer.
        if (this.#engineSizeKey !== '0|0' && this.selection.renderer === 'webgl' && this.#visibilityReported) { engine.resize(0, 0); this.#engineSizeKey = '0|0'; }
        this.#syncGlow(engine);
      } catch { this.#engineError(); }
      return;
    }
    this.schedule();
  }

  private observeMountedEligibility(surface: HTMLElement): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view?.MutationObserver || this.#releaseFences) return;
    const epoch = this.engineEpoch;
    this.#releaseFences = observeAncestorFences(surface, () => {
      if (epoch !== this.engineEpoch || this.#engineSurface !== surface || !this.host.isConnected) return;
      if (!view.IntersectionObserver) this.visible = surface.clientWidth > 0 && surface.clientHeight > 0;
      this.syncVisibility();
    });
  }

  private rgba(value: string): readonly [number, number, number, number] {
    const previous = this.#rgbaCache.get(value); if (previous) return previous;
    const color = readCanvasRgba(this.host.ownerDocument, value);
    if (!color) throw new Error('Unavailable graph color');
    const [r, g, b, a] = color;
    const result = [r / 255, g / 255, b / 255, a] as const; this.#rgbaCache.set(value, result); return result;
  }
  #engineState() {
    const nodes = this.#columnScene?.data.nodeCount ?? this.world.length;
    const nodeRow = (id: string) => this.#columnScene ? this.#columnScene.nodeIndex(id) : this.#nodeIndexById.get(id);
    const key = this.#columnScene ?? this.world;
    if (key !== this.#edgeRowsKey) { this.#edgeRowsKey = key; this.edgeRows.clear();
      if (this.#columnScene) this.#columnScene.edgeRows.forEach((original, row) => this.edgeRows.set(`column-edge-${original}`, nodes + row));
      else this.edges.forEach((edge, row) => this.edgeRows.set(graphLinkIdentity(edge), nodes + row)); }
    const edges = this.edgeRows;
    const map = (nodeIds: readonly string[], edgeIds: readonly string[]) => { const result = new Set<number>(); for (const id of nodeIds) { const row = nodeRow(id); if (row !== undefined) result.add(row); } for (const id of edgeIds) { const row = edges.get(id); if (row !== undefined) result.add(row); } return result; };
    return { selected: map(this.host.selectedNodeIds, this.host.selectedEdgeIds), dimmed: map(this.host.dimmedNodeIds, this.host.dimmedEdgeIds),
      focus: this.host.focusNodeId ? nodeRow(this.host.focusNodeId) ?? -1 : -1,
      hover: this.hover ? this.hover.kind === 'node' ? nodeRow(this.hover.id) ?? -1 : edges.get(this.hover.id) ?? -1 : -1 };
  }
  private columnData(paint: GraphBuiltin3dPaint) {
    const scene = this.#columnScene!, data = scene.data;
    const palette = this.options.categoryColors();
    const colors = new Float32Array(data.nodeCount * 4), edges = new Float32Array(data.source.length * 4);
    // Resolve each palette entry once; the row loops below can span hundreds of thousands of items.
    const tuples = palette.map((color) => this.rgba(color));
    for (let row = 0; row < data.nodeCount; row++) colors.set(tuples[(data.categories?.[row] ?? 0) % tuples.length]!, row * 4);
    for (let row = 0; row < data.source.length; row++) edges.set(tuples[(data.edgeCategories?.[row] ?? 0) % tuples.length]!, row * 4);
    const labelLimit = Math.min(256, Math.floor(4 * 1024 * 1024 / Math.max(1, data.nodeCount)));
    const labels = data.labels ?? Array.from(scene.nodeRows, (row) => this.columns!.columns.ids[row]!.slice(0, labelLimit));
    return { ...data, labels, nodeLabels: this.host.nodeLabels === 'always' ? 'always' as const : this.host.nodeLabels === 'none' ? 'none' as const : 'zoom' as const, withEdgeLabels: false,
      spatialAppearance: { ...data.spatialAppearance, edgeCurvatures: data.edgeCurvature, nodeColors: colors, edgeColors: edges, dimmedOpacity: paint.dimmedOpacity } };
  }
  #panCamera(dx: number, dy: number): LyraGraphCamera {
    if (this.preference !== 'webgl') return panGraphCamera(this.currentCamera, dx, dy, this.viewport());
    const camera = this.currentCamera, units = 2 * camera.distance * Math.tan(Math.PI / 8) / this.viewport().height;
    const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw), sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
    return graphWebglCamera({ ...camera, target: { x: camera.target.x - units * (cy * dx + sy * sp * dy), y: camera.target.y - units * cp * dy, z: camera.target.z - units * (-sy * dx + cy * sp * dy) } }, camera);
  }
  #drawEngine(initial = false): void {
    const engine = this.engine; if (!engine || this.selection.renderer !== 'webgl') return;
    if (!this.#spatialEligible()) { this.syncVisibility(); return; }
    // Seamlessly upgrade from the zero-Three.js graph-gl2 default to the full Three.js companion
    // when custom 3D triangle node meshes or Three.js post-processing glow are requested dynamically.
    if (this.adapter.usingDefaultGl2 && (this.host.nodeRenderer != null || this.host.glow === true)) {
      this.closeEngine();
      this.#ensureEngine();
      return;
    }
    const paint = this.paint ??= this.options.paint(this.world, this.edges), size = this.viewport();
    const key = this.#columnScene ?? this.world;
    let pushed = false;
    try {
      if (key !== this.#engineDataKey || paint !== this.#enginePaintKey) {
        const input = this.#columnScene ? this.columnData(paint) : graphWebglData(this.world, this.edges, paint, (color) => this.rgba(color));
        if (key !== this.#engineDataKey) { engine.setData(input, this.#engineRevision++); pushed = true; }
        else engine.setAppearance({ spatialAppearance: { ...input.spatialAppearance, ...(this.#meshKey === key && this.#meshRenderer === this.host.nodeRenderer && this.meshes ? { nodeMeshes: this.meshes } : {}) }, labels: 'labels' in input ? input.labels : undefined, nodeLabels: input.nodeLabels, withEdgeLabels: input.withEdgeLabels });
        this.#engineDataKey = key; this.#enginePaintKey = paint;
      }
      const view = this.host.ownerDocument.defaultView;
      // The host's inherited data-lr-motion scope as well as the OS preference, like every other motion.
      const reducedMotion = prefersReducedMotion(this.host), forcedColors = view?.matchMedia('(forced-colors: active)').matches ?? false;
      const direction = this.options.direction();
      const styleKey = [paint.text, paint.selected, paint.font, paint.fontSize, view?.devicePixelRatio, reducedMotion, forcedColors, direction].join('|');
      if (styleKey !== this.#engineStyleKey) { this.#engineStyleKey = styleKey; engine.setStyle({ background: 'rgba(0,0,0,0)', foreground: paint.text, muted: paint.text, accent: paint.selected, focus: paint.selected,
        palette: [paint.text], fontFamily: paint.font, fontSize: paint.fontSize, devicePixelRatio: view?.devicePixelRatio ?? 1, reducedMotion, forcedColors, direction }); }
      const stateInputs = [key, this.host.selectedNodeIds, this.host.selectedEdgeIds, this.host.dimmedNodeIds, this.host.dimmedEdgeIds, this.host.focusNodeId, this.hover?.kind, this.hover?.id];
      if (!this.#stateInputs || stateInputs.some((value, index) => value !== this.#stateInputs![index])) { this.#stateInputs = stateInputs; engine.setState?.(this.#engineState()); }
      const sizeKey = `${size.width}|${size.height}`; if (sizeKey !== this.#engineSizeKey) { this.#engineSizeKey = sizeKey; engine.resize(size.width, size.height); }
      // Consume initial fit only after the companion receives a nonempty current scene.
      const count = this.#columnScene?.data.nodeCount ?? this.world.length;
      let cameraChanged = false;
      if ((initial || pushed) && count > 0 && !this.host.camera && (!this.#cameraInitialized || this.#pendingInitialFit)) {
        if (engine.fit) { this.currentCamera = graphWebglCamera(engine.fit(), this.currentCamera); this.fittedDistance = this.currentCamera.distance; }
        this.#cameraInitialized = true; this.#pendingInitialFit = false; cameraChanged = true;
      }
      const queued = this.#pendingEngineFit;
      if (queued) {
        this.#pendingEngineFit = undefined;
        if (engine.fit) { this.currentCamera = this.#normalizeCamera(engine.fit(queued.padding)); this.fittedDistance = this.currentCamera.distance; this.#pendingInitialFit = false; this.#notifyCamera = true; cameraChanged = true; }
      }
      if (initial || cameraChanged) engine.setCamera(this.currentCamera);
      this.#syncCustomNodes(engine, key);
      this.#syncGlow(engine);
      this.#drawEngineLabels(paint, size);
    } catch { this.closeEngine(); this.#failEngine('error'); }
  }
  #syncCustomNodes(engine: GraphComponentEngine, key: object): void {
    if (!this.#spatialEligible()) return;
    const renderer = this.host.nodeRenderer;
    if (this.#meshKey === key && this.#meshRenderer === renderer) {
      if (this.#meshAppliedEngine !== engine && !this.#meshPending && !this.meshUnavailable) {
        if (this.meshes) engine.setNodeMeshes?.(this.meshes);
        this.#meshAppliedEngine = engine;
      }
      return;
    }
    const hadMeshes = this.meshes !== undefined, hadNotice = this.#meshFailed || this.meshUnavailable;
    this.#meshAbort?.abort(); this.#meshAbort = undefined; this.#meshNext = undefined;
    this.#meshEpoch++; this.#meshKey = key; this.#meshRenderer = renderer; this.meshes = undefined;
    this.#meshPending = false; this.#meshFailed = false; this.meshUnavailable = false; this.#meshAppliedEngine = engine;
    if (hadMeshes && typeof engine.setNodeMeshes === 'function') engine.setNodeMeshes(undefined);
    if (renderer === undefined || renderer === null) { if (hadMeshes || hadNotice) this.options.repaint(); return; }
    let capability = false;
    try { capability = typeof engine.setNodeMeshes === 'function'; } catch { /* Optional capability is unavailable. */ }
    if (!capability) { this.meshUnavailable = true; this.options.repaint(); return; }
    const epoch = this.#meshEpoch, columns = this.columns, source = this.source, hidden = this.host.hiddenTypes, preference = this.host.engine;
    const abort = new AbortController(); this.#meshAbort = abort;
    const current = () => !abort.signal.aborted && epoch === this.#meshEpoch && this.host.engine === preference && this.host.isConnected && this.host.view === '3d' && this.engine === engine && this.selection.renderer === 'webgl' &&
      this.host.nodeRenderer === renderer && this.host.hiddenTypes === hidden && this.#spatialEligible() && !this.options.sourceMode?.() &&
      (columns ? this.options.columns?.() === columns : !this.options.columns?.() && this.options.model() === source);
    const count = this.#columnScene?.data.nodeCount ?? this.world.length;
    const scene = this.#columnScene, world = this.world;
    this.#meshPending = true;
    const start = () => {
      if (!current()) return;
      return this.admitNodeRenderer(renderer, count, (index) => {
        if (scene) return Object.freeze({ id: columns!.columns.ids[scene.nodeRows[index]!]!, index });
        const node = Object.freeze({ ...world[index]!.node });
        return Object.freeze({ id: node.id, index, node });
      }, current, () => yieldGraphNodeRendererTask(this.host.ownerDocument.defaultView, abort.signal), abort.signal).then((meshes) => {
        if (!current()) return;
        this.#meshPending = false;
        // A companion can change the renderer while accepting the meshes. Keep the
        // pending geometry owned so the replacement can clear it on its next update.
        this.meshes = meshes;
        try { engine.setNodeMeshes!(meshes); }
        catch (error) {
          if (!current()) return;
          let reason: 'invalid' | 'budget' = 'invalid';
          if (error && typeof error === 'object') {
            const descriptor = Object.getOwnPropertyDescriptor(error, 'reason');
            if (!current()) return;
            if (descriptor && 'value' in descriptor && descriptor.value === 'budget') reason = 'budget';
          }
          const refusal = new Error('Graph node renderer admission failed') as Error & { reason: 'invalid' | 'budget' };
          refusal.name = 'GraphNodeRendererError';
          refusal.reason = reason;
          throw refusal;
        }
        if (!current()) return;
        this.options.repaint();
      }).catch((error: unknown) => {
        if (!current()) return;
        this.#meshPending = false; this.meshes = undefined; this.#meshFailed = true;
        try { engine.setNodeMeshes!(undefined); } catch { /* Keep the current ordinary scene after refusal. */ }
        if (!current()) return;
        const detail: LyraGraphNodeRenderErrorDetail = isNodeRendererError(error) ?
          { reason: error.reason, ...(error.nodeId === undefined ? {} : { nodeId: error.nodeId }) } : { reason: 'invalid' };
        this.options.afterUpdate(() => { if (current()) this.options.nodeRenderError?.(detail); }, 'graph-node-render-error');
        this.options.repaint();
      });
    };
    this.#startMeshTask(start);
  }

  #startMeshTask(start: () => Promise<void> | undefined): void {
    this.#meshNext = start;
    if (this.#meshTask) return;
    const next = this.#meshNext; this.#meshNext = undefined;
    const task = Promise.resolve(next()); this.#meshTask = task;
    void task.then(() => {
      if (this.#meshTask !== task) return;
      this.#meshTask = undefined;
      const pending = this.#meshNext; if (pending) this.#startMeshTask(pending);
    });
  }

  protected admitNodeRenderer(...args: Parameters<typeof admitGraphNodeRenderer>): ReturnType<typeof admitGraphNodeRenderer> {
    return import('./graph-node-renderer.js').then(({ admitGraphNodeRenderer }) => admitGraphNodeRenderer(...args));
  }

  #syncGlow(engine: GraphComponentEngine): void {
    const preference = this.host.glow === true;
    const enabled = preference && this.#spatialEligible();
    if (this.#glowEngine === engine && this.#glowRequested === enabled) return;
    if (!enabled && this.#glowEngine !== engine) { this.glowUnavailable = false; return; }
    const epoch = ++this.#glowEpoch; this.#glowEngine = engine; this.#glowRequested = enabled; this.glowUnavailable = false;
    let capability = false; try { capability = typeof engine.setGlow === 'function'; } catch { /* Optional capability is unavailable. */ }
    if (!capability) { this.glowUnavailable = enabled; this.options.repaint(); return; }
    // Context loss switches renderers before the next render hides the surface. Judge failures
    // by the active engine.
    const current = () => epoch === this.#glowEpoch && this.host.isConnected && this.#activeEngine === engine && this.host.view === '3d' && (this.host.glow === true) === preference && (preference && this.#spatialEligible()) === enabled;
    if (!current()) return;
    let pending: Promise<void>;
    try { pending = engine.setGlow!(enabled); }
    catch { if (current()) { this.#engineError(); this.options.repaint(); } return; }
    void Promise.resolve(pending).then(() => { if (current()) this.options.repaint(); }).catch(() => {
      if (!current()) return;
      this.#engineError(); this.options.repaint();
    });
  }

  #drawEngineLabels(paint: GraphBuiltin3dPaint, size: SpatialViewport): void {
    const canvas = this.#engineSurface?.querySelector<HTMLCanvasElement>('[data-graph-labels]'); const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !this.engine) return;
    if (this.#columnScene) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
    const allocation = spatialCanvasAllocation(canvas, size);
    const width = allocation.pixelWidth, height = allocation.pixelHeight;
    // Resizing reallocates the backing store, so an unchanged size only clears it.
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, width, height); }
    ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
    ctx.font = `${paint.fontSize}px ${paint.font}`; ctx.fillStyle = paint.text; ctx.textBaseline = 'middle'; ctx.globalAlpha = 1;
    const zoom = this.fittedDistance / this.currentCamera.distance;
    if (this.host.nodeLabels !== 'none' && (this.host.nodeLabels === 'always' || zoom >= 0.5)) {
      // The projection places the label beyond the physical right edge of the node.
      ctx.textAlign = 'left';
      const dimmedNodes = selectedIds(this.host.dimmedNodeIds);
      const count = this.world.length;
      if (count <= 64) {
        for (let row = 0; row < count; row++) {
          const point = this.engine.project?.(row), position = this.engine.positionOf?.(row); if (!point || !position) continue;
          const label = ownGraphText(this.world[row]!.node, 'label') ?? this.world[row]!.node.id;
          const id = this.world[row]!.node.id;
          const projected = projectSpatialPoint(position, this.currentCamera, size); const radius = this.world[row]?.radius ?? 15;
          if (!projected || point.x < -512 || point.x > size.width || point.y < 0 || point.y > size.height) continue;
          ctx.globalAlpha = dimmedNodes.has(id) ? paint.dimmedOpacity : 1;
          if (paint.labelHalo) {
            ctx.strokeStyle = paint.labelHalo;
            ctx.lineWidth = 2;
            ctx.strokeText(label, point.x + radius * projected.scale + 4, point.y);
          }
          ctx.fillText(label, point.x + radius * projected.scale + 4, point.y);
        }
      } else {
        // Dense graphs bucket labels into 128px screen cells and cap total text draws per frame
        // so pan/zoom/hover never paint thousands of overlapping labels.
        const selectedNodes = selectedIds(this.host.selectedNodeIds);
        const focusId = this.host.focusNodeId;
        const hoverId = this.hover?.kind === 'node' ? this.hover.id : undefined;
        const cam = this.currentCamera;
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        const tx = cam.target.x, ty = cam.target.y, tz = cam.target.z, dist = cam.distance;
        const near = Math.max(0.01, dist * 0.0001);
        const focalPx = size.height / (2 * Math.tan(Math.PI / 8));
        const halfW = size.width * 0.5, halfH = size.height * 0.5;
        const useWorldCoords = this.adapter.usingDefaultGl2;
        const cellPx = 128;
        const buckets = new Map<number, { x: number; y: number; text: string; priority: number; dimmed: boolean }[]>();
        for (let row = 0; row < count; row++) {
          const entry = this.world[row]!;
          const pos = useWorldCoords ? entry.position : this.engine.positionOf?.(row);
          if (!pos) continue;
          const dx = pos.x - tx, dy = pos.y - ty, dz = pos.z - tz;
          const rx = cy * dx - sy * dz, rz = sy * dx + cy * dz;
          const eyeZ = dist - (sp * dy + cp * rz);
          if (!(eyeZ >= near)) continue;
          const scale = focalPx / eyeZ;
          const px = halfW + rx * scale;
          const py = halfH + (cp * dy - sp * rz) * scale;
          if (px < -128 || px > size.width + 64 || py < -32 || py > size.height + 32) continue;
          const id = entry.node.id;
          const label = ownGraphText(entry.node, 'label') ?? id;
          const isSelected = selectedNodes.has(id);
          const isFocused = focusId === id;
          const isHovered = hoverId === id;
          const priority = (isSelected ? 1_000_000 : 0) + (isFocused ? 900_000 : 0) + (isHovered ? 500_000 : 0) + entry.radius;
          const cx = Math.floor(px / cellPx);
          const cyCell = Math.floor(py / cellPx);
          const bucketKey = (cx + 0x40000) * 0x80000 + (cyCell + 0x40000);
          let bucket = buckets.get(bucketKey);
          if (!bucket) { bucket = []; buckets.set(bucketKey, bucket); }
          const candidate = {
            x: px + entry.radius * scale + 4,
            y: py,
            text: label,
            priority,
            dimmed: !isSelected && !isFocused && !isHovered && dimmedNodes.has(id),
          };
          if (bucket.length < 2) {
            bucket.push(candidate);
            if (bucket.length === 2 && bucket[1]!.priority > bucket[0]!.priority) {
              const tmp = bucket[0]!; bucket[0] = bucket[1]!; bucket[1] = tmp;
            }
          } else if (priority > bucket[1]!.priority) {
            bucket[1] = candidate;
            if (bucket[1]!.priority > bucket[0]!.priority) {
              const tmp = bucket[0]!; bucket[0] = bucket[1]!; bucket[1] = tmp;
            }
          }
        }
        const winners: { x: number; y: number; text: string; priority: number; dimmed: boolean }[] = [];
        for (const bucket of buckets.values()) {
          for (let i = 0; i < bucket.length; i++) winners.push(bucket[i]!);
        }
        if (winners.length > 256) {
          winners.sort((a, b) => b.priority - a.priority);
          winners.length = 256;
        }
        if (paint.labelHalo) {
          ctx.strokeStyle = paint.labelHalo;
          ctx.lineWidth = 2;
        }
        for (let i = 0; i < winners.length; i++) {
          const item = winners[i]!;
          ctx.globalAlpha = item.dimmed ? paint.dimmedOpacity : 1;
          if (paint.labelHalo) ctx.strokeText(item.text, item.x, item.y);
          ctx.fillText(item.text, item.x, item.y);
        }
      }
    }
    if (!this.#columnScene && this.host.withEdgeLabels && zoom >= finiteRange(this.host.edgeLabelMinZoom, 0.6, 0.001, 1000)) {
      const engine = this.engine;
      const dimmedEdges = selectedIds(this.host.dimmedEdgeIds);
      // Each endpoint is read from the engine once per frame, however many labeled edges share it.
      const positions = new Map<string, LyraGraphPosition | null | undefined>();
      const endpointPosition = (id: string): LyraGraphPosition | null | undefined => {
        if (positions.has(id)) return positions.get(id);
        const row = this.#nodeIndexById.get(id);
        const pos = row !== undefined ? engine.positionOf?.(row) : undefined;
        positions.set(id, pos);
        return pos;
      };
      // Edge labels keep the direction-relative anchor; a retained context may still hold 'left'.
      ctx.textAlign = 'start';
      for (const edge of this.edges) {
        const label = ownGraphText(edge, 'label');
        if (!label || !paint.visibleEdges.has(graphLinkIdentity(edge))) continue;
        const a = endpointPosition(edge.source), b = endpointPosition(edge.target); if (!a) continue;
        const radius = this.#worldById.get(edge.source)?.radius ?? 15;
        const curvature = normalizeGraphCurvature(edge.curvature);
        const anchor = edge.source === edge.target ? { x: a.x, y: a.y - radius * 3.2, z: a.z } : b ? curvature !== 0 ? graphCurvePoint(a, b, curvature, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 } : { x: a.x + 14, y: a.y - 14, z: a.z };
        const point = projectSpatialPoint(anchor, this.currentCamera, size); if (!point) continue;
        ctx.globalAlpha = dimmedEdges.has(graphLinkIdentity(edge)) ? paint.dimmedOpacity : 1; ctx.fillText(label, point.x, point.y - paint.fontSize);
      }
    }
    ctx.globalAlpha = 1;
  }

  prepare(): void {
    const preference = this.options.sourceMode?.() ? 'builtin' : this.host.engine ?? 'builtin';
    if (this.preference !== preference) { this.closeEngine(); this.preference = preference; this.selection.prefer(preference); this.fallback = undefined; this.#contextFailed = false; }
    const columns = this.options.columns?.();
    if (columns) {
      if (this.columns !== columns || this.hiddenTypes !== this.host.hiddenTypes) {
        this.columns = columns; this.hiddenTypes = this.host.hiddenTypes; this.#columnScene = graphEngineColumnScene(columns, this.hiddenTypes);
        this.world = []; this.edges = []; this.items = []; this.#worldById.clear(); this.#nodeIndexById.clear(); this.source = undefined;
        this.paint = undefined; this.#engineDataKey = undefined; this.page = Math.min(this.page, Math.max(0, Math.ceil(this.itemCount / PAGE_SIZE) - 1)); this.#setHover(undefined);
      }
      if (this.selection.renderer === 'builtin' && this.host.view === '3d') this.#failEngine('unsupported');
      this.#admitCamera(); return;
    }
    if (this.columns) { this.columns = undefined; this.#columnScene = undefined; this.source = undefined; this.#engineDataKey = undefined; }
    const model = this.options.model();
    if (this.source !== model || this.hiddenTypes !== this.host.hiddenTypes) {
      this.source = model;
      this.hiddenTypes = this.host.hiddenTypes;
      const hidden = new Set(this.host.hiddenTypes);
      const allIds = new Set(model.nodes.map((node) => node.id));
      this.world = model.nodes.filter((node) => node.type == null || !hidden.has(node.type)).map((node) => ({
        node, position: spatialNodePosition(node), radius: finiteRange(node.radius ?? 15, 15, 6, 24), shape: this.options.nodeShape(node),
      }));
      this.#worldById = new Map(this.world.map((node) => [node.node.id, node]));
      this.#nodeIndexById = new Map(this.world.map((node, index) => [node.node.id, index]));
      this.edges = model.links.filter((edge) => this.#worldById.has(edge.source) && (this.#worldById.has(edge.target) || !allIds.has(edge.target)));
      const communityMembers = new Map<string, Set<string>>();
      for (const { node } of this.world) {
        if (!node.communityId) continue;
        let members = communityMembers.get(node.communityId);
        if (!members) communityMembers.set(node.communityId, (members = new Set()));
        members.add(node.id);
      }
      this.#communityCounts = new Map();
      const communities = model.communities.filter((community) => {
        const members = communityMembers.get(community.id) ?? new Set<string>();
        for (const id of community.memberIds) if (this.#worldById.has(id)) members.add(id);
        this.#communityCounts.set(community.id, members.size);
        return members.size > 0;
      });
      this.items = [
        ...this.world.map(({ node }): ListItem => ({ kind: 'node', node })),
        ...this.edges.map((edge): ListItem => ({ kind: 'link', edge })),
        ...communities.map((community): ListItem => ({ kind: 'community', community })),
      ];
      const focused = activeElementIn(this.host.shadowRoot);
      if (focused?.getAttribute('part') === 'spatial-list-item') {
        const id = focused.getAttribute('data-node-id');
        if (id && !this.#worldById.has(id)) this.#focusAfterViewChange = true;
      }
      this.page = Math.min(this.page, Math.max(0, Math.ceil(this.itemCount / PAGE_SIZE) - 1));
      this.builtin?.invalidate();
      this.#setHover(undefined);
      if (!this.#cameraInitialized && this.world.length) {
        this.currentCamera = fittedGraphCamera(this.world, this.viewport(), undefined, this.edges);
        this.fittedDistance = this.currentCamera.distance;
        this.#cameraInitialized = true;
        this.#pendingInitialFit = true;
      }
    }
    this.#admitCamera();
  }

  #normalizeCamera(value: unknown): LyraGraphCamera { return this.preference === 'webgl' ? graphWebglCamera(value, this.currentCamera) : normalizeGraphCamera(value, this.currentCamera); }
  /** Whether WebGL is the renderer but its companion does not hold the current scene yet, because
   *  it is absent, still loading or one push behind. */
  #enginePendingScene(): boolean {
    return this.selection.renderer === 'webgl' && (!this.engine || this.#engineDataKey !== (this.#columnScene ?? this.world));
  }
  #admitCamera(): void {
    if (this.#authoredCamera !== this.host.camera) {
      this.#authoredCamera = this.host.camera;
      this.#pendingInitialFit = false;
      this.#pendingEngineFit = undefined;
      this.currentCamera = this.#authoredCamera ? this.#normalizeCamera(this.#authoredCamera) : fittedGraphCamera(this.world, this.viewport(), undefined, this.edges);
      if (!this.#authoredCamera && this.#enginePendingScene()) {
        // The companion does not hold this scene yet: fit it right after the scene is pushed.
        this.#pendingInitialFit = true;
        this.builtin?.invalidate();
        return;
      }
      const engine = this.#activeEngine;
      if (engine && !this.#engineOperation(engine, current => {
        if (!this.#authoredCamera && engine.fit) {
          const camera = this.#normalizeCamera(engine.fit());
          if (!current()) return;
          this.currentCamera = camera;
        }
        engine.setCamera(this.currentCamera);
      })) return;
      this.builtin?.invalidate();
    }
  }

  update(repaint = true): void {
    if (!this.host.isConnected || this.host.view === '2d') { this.disconnect(); return; }
    if (repaint) { this.paint = undefined; this.#rgbaCache.clear(); }
    const next = this.host.renderRoot.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]') ?? undefined;
    const engineSurface = this.host.renderRoot.querySelector<HTMLElement>('[data-webgl-host]') ?? undefined;
    if (this.#engineSurface !== engineSurface) { this.closeEngine(); this.#engineSurface = engineSurface; }
    if (this.canvas !== next) {
      this.#cancelGesture(); this.builtin?.dispose(); this.builtin = undefined; this.canvas = next;
      this.#fitInitialCanvas();
      try { this.context = next?.getContext('2d') ?? undefined; } catch { this.context = undefined; }
      if (next && this.context) {
        if (this.#builtinCtor) this.builtin = new this.#builtinCtor(next, this.context);
        else this.#ensureBuiltinEngine();
      }
      if (next && !this.context && !this.#contextFailed) {
        this.#contextFailed = true;
        this.options.afterUpdate(() => { if (!this.#contextFailed || this.host.view !== '3d') return; this.#failEngine('unsupported'); this.options.unavailable(); this.options.repaint(); }, 'graph-spatial-context');
      }
    }
    const surface = this.selection.renderer === 'webgl' ? engineSurface : next;
    if (this.#observedSurface !== surface) {
      this.resize?.disconnect(); this.intersection?.disconnect(); this.#stopDpr?.(); this.#stopDpr = undefined; this.#observedSurface = surface; this.visible = this.selection.renderer !== 'webgl';
      const document = this.host.ownerDocument, view = document.defaultView;
      if (surface && view) {
        const current = (): boolean => this.host.isConnected && this.host.ownerDocument === document && this.#observedSurface === surface;
        // Zoom and display moves can change DPR without resizing. Refresh both canvases and the
        // companion style.
        this.#stopDpr = watchDevicePixelRatio(view, () => { if (current()) this.invalidate(); });
        const Resize = view.ResizeObserver;
        if (Resize) {
          const observer = new Resize(() => {
            if (this.resize !== observer || !current()) return;
            this.#fitInitialCanvas(); this.builtin?.invalidate(); this.syncVisibility(); this.schedule();
          });
          this.resize = observer; observer.observe(surface);
        }
        const Intersection = view.IntersectionObserver;
        if (Intersection) {
          this.#visibilityReported = false;
          const observer = new Intersection((entries) => {
            if (this.intersection !== observer || !current()) return;
            // An IntersectionObserver callback always receives at least one entry.
            this.visible = entries.at(-1)!.isIntersecting; this.#visibilityReported = true; this.syncVisibility();
            if (this.visible) { this.#ensureEngine(); this.schedule(); }
          });
          this.intersection = observer; observer.observe(surface);
        }
        else this.visible = surface.clientWidth > 0 && surface.clientHeight > 0;
      }
    }
    this.#syncNoteRegions();
    this.#ensureEngine();
    if (this.canvas && this.context && !this.builtin && this.selection.renderer !== 'webgl') {
      if (this.#builtinCtor) this.builtin = new this.#builtinCtor(this.canvas, this.context);
      else this.#ensureBuiltinEngine();
    }
    this.schedule();
    if (this.#focusAfterViewChange) {
      this.#focusAfterViewChange = false;
      (this.host.renderRoot.querySelector<HTMLElement>('[part="spatial-list-item"]') ?? this.host.renderRoot.querySelector<HTMLElement>('[part="spatial-canvas"]') ?? this.host.renderRoot.querySelector<HTMLElement>('[data-spatial-action="3d"]'))?.focus();
    }
  }

  #syncNoteRegions(): void {
    const live = new Set(this.host.renderRoot.querySelectorAll<HTMLElement>('.spatial-scene > .spatial-notes'));
    for (const [notes, region] of this.#noteRegions) if (!live.has(notes)) { region(); this.#noteRegions.delete(notes); }
    for (const notes of live) {
      const region = this.#noteRegions.get(notes);
      if (region) { region.refresh(); continue; }
      // Named by its visible text, so only the tab stop is added; no landmark per text group.
      this.#noteRegions.set(notes, makeScrollRegionFocusable(notes, undefined, { role: false }));
    }
  }

  disconnect(): void {
    for (const region of this.#noteRegions.values()) region();
    this.#noteRegions.clear();
    // A focused surface removed from the document gets no focusout, so its focus-scoped
    // non-passive wheel listener is released here.
    this.canvas?.removeEventListener('wheel', this.wheel);
    this.#engineSurface?.removeEventListener('wheel', this.wheel);
    this.closeEngine(); this.#pendingEngineFit = undefined; this.#stopDpr?.(); this.#stopDpr = undefined; this.meshes = undefined; this.#meshKey = undefined; this.#meshRenderer = undefined; this.#meshFailed = false; this.meshUnavailable = false; this.#noticeMounted = false; this.#customNoticeShown = false; this.#glowNoticeShown = false; this.preference = undefined; this.fallback = undefined; this.#engineSurface = undefined; this.#observedSurface = undefined;
    this.#cancelHover();
    this.#builtinEpoch++;
    this.#builtinLoad = undefined;
    this.builtin?.dispose(); this.builtin = undefined;
    this.#cancelGesture();
    this.frame.cancel();
    this.#notifyCamera = false;
    this.#lastKeyActivation = undefined;
    this.resize?.disconnect(); this.resize = undefined;
    this.intersection?.disconnect(); this.intersection = undefined;
    this.canvas = undefined;
    this.context = undefined;
    this.hover = undefined;
    this.paint = undefined;
    this.edgeRows.clear();
    this.#rgbaCache.clear();
    this.visible = true;
    this.#visibilityReported = true;
    this.#contextFailed = false;
  }

  invalidate(): void { this.paint = undefined; this.builtin?.invalidate(); this.schedule(); }

  #fitInitialCanvas(): void {
    if (!this.#pendingInitialFit || !this.canvas?.clientWidth || !this.canvas.clientHeight) return;
    this.#pendingInitialFit = false;
    this.currentCamera = fittedGraphCamera(this.world, this.viewport(), undefined, this.edges);
    this.fittedDistance = this.currentCamera.distance;
    this.builtin?.invalidate();
  }

  private viewport(): SpatialViewport {
    const surface = this.selection.renderer === 'webgl' ? this.#engineSurface : this.canvas;
    return { width: Math.max(1, surface?.clientWidth || this.options.viewport().width), height: Math.max(1, surface?.clientHeight || this.options.viewport().height) };
  }

  #engineQueryCurrent(): () => boolean {
    const engine = this.engine, surface = this.#engineSurface, key = this.#columnScene ?? this.world;
    const columns = this.columns, source = this.source, hidden = this.hiddenTypes, ownerDocument = this.host.ownerDocument;
    return () => this.host.isConnected && this.host.ownerDocument === ownerDocument && this.host.view === '3d' &&
      this.host.engine === 'webgl' && this.selection.renderer === 'webgl' && this.engine === engine &&
      this.#engineSurface === surface && this.#engineDataKey === key && this.host.hiddenTypes === hidden && !this.options.sourceMode?.() &&
      (columns ? this.options.columns?.() === columns : !this.options.columns?.() && this.options.model() === source);
  }

  position(id: string): LyraGraphPosition | undefined {
    this.prepare(); const row = this.#columnScene?.nodeIndex(id) ?? this.#nodeIndexById.get(id);
    if (row !== undefined && this.host.view === '3d' && this.#engineDataKey === (this.#columnScene ?? this.world) && this.selection.renderer === 'webgl') {
      const current = this.#engineQueryCurrent();
      if (!current()) return undefined;
      try {
        const point = this.engine?.positionOf?.(row);
        if (!current()) return undefined;
        if (point !== undefined && point !== null) {
          const validated = { x: 0, y: 0, z: 0 };
          for (const axis of ['x', 'y', 'z'] as const) {
            const coordinate = getOwnDataDescriptor(point, axis);
            if (!current() || typeof coordinate !== 'object' || typeof coordinate.value !== 'number' || !Number.isFinite(coordinate.value)) return undefined;
            validated[axis] = coordinate.value;
          }
          return Object.freeze(validated);
        }
      } catch { return undefined; }
    }
    if (this.#columnScene) { const data = this.#columnScene.data; if (row === undefined) return undefined; return data.positions ? Object.freeze({ x: data.positions[row * 3]!, y: data.positions[row * 3 + 1]!, z: data.positions[row * 3 + 2]! }) : spatialNodePosition({ id }); }
    return this.#worldById.get(id)?.position;
  }

  screenPosition(id: string): { x: number; y: number } | undefined {
    if (this.host.view !== '3d' || this.selection.renderer === 'list') return undefined;
    if (this.selection.renderer === 'webgl') {
      const engine = this.engine, surface = this.#engineSurface, current = this.#engineQueryCurrent();
      if (!surface || !current()) return undefined;
      const row = this.#columnScene?.nodeIndex(id) ?? this.#nodeIndexById.get(id);
      if (row === undefined) return undefined;
      try {
        const point = engine?.project?.(row); if (!point || !current()) return undefined;
        const x = getOwnDataDescriptor(point, 'x'); if (!current()) return undefined;
        const y = getOwnDataDescriptor(point, 'y'); if (!current()) return undefined;
        if (typeof x !== 'object' || typeof y !== 'object' || typeof x.value !== 'number' || typeof y.value !== 'number' ||
          !Number.isFinite(x.value) || !Number.isFinite(y.value)) return undefined;
        const bounds = surface.getBoundingClientRect(); if (!current() || !(bounds.width > 0) || !(bounds.height > 0)) return undefined;
        const host = this.host.getBoundingClientRect(); if (!current()) return undefined;
        // The engine projects into the surface's layout pixels; the result is visual pixels.
        const scale = layoutScale(surface); if (!current()) return undefined;
        const visual = { x: bounds.left - host.left + x.value * scale.x, y: bounds.top - host.top + y.value * scale.y };
        return current() && Number.isFinite(visual.x) && Number.isFinite(visual.y) ? visual : undefined;
      } catch { return undefined; }
    }
    if (!this.canvas) return undefined;
    const node = this.#worldById.get(id);
    const point = node && projectSpatialPoint(node.position, this.currentCamera, this.viewport());
    if (!point) return undefined;
    const bounds = this.canvas.getBoundingClientRect(), hostBounds = this.host.getBoundingClientRect();
    if (!(bounds.width > 0) || !(bounds.height > 0)) return undefined;
    const scale = layoutScale(this.canvas);
    return { x: bounds.left - hostBounds.left + point.x * scale.x, y: bounds.top - hostBounds.top + point.y * scale.y };
  }

  fit(padding?: number): void {
    this.prepare();
    const engine = this.engine;
    // Fit after pushing the current scene to avoid framing stale data. While loading, use the
    // builtin fit for the mount camera and refit in the companion.
    const queued = this.#enginePendingScene() ? { padding } : undefined;
    if (queued && engine) { this.#pendingEngineFit = queued; this.schedule(); return; }
    if (this.selection.renderer === 'webgl' && engine) {
      let camera: LyraGraphCamera | undefined;
      if (!this.#engineOperation(engine, () => { if (engine.fit) camera = this.#normalizeCamera(engine.fit(padding)); })) return;
      if (camera) { this.fittedDistance = camera.distance; this.#changeCamera(camera); return; }
    }
    if (!this.world.length) {
      // Typed columns have no builtin scene to fit meanwhile, only the one the companion will hold.
      if (this.#columnScene?.data.nodeCount) this.#pendingEngineFit = queued;
      return;
    }
    const camera = fittedGraphCamera(this.world, this.viewport(), padding, this.edges);
    this.fittedDistance = camera.distance;
    this.#changeCamera(camera);
    this.#pendingEngineFit = queued;
  }

  focusNode(id: string, zoom?: number): boolean {
    this.prepare();
    const position = this.position(id);
    if (!position) return false;
    if (this.host.view === 'list' || this.#contextFailed || this.selection.renderer === 'list') {
      this.page = Math.floor((this.#columnScene?.nodeIndex(id) ?? this.#nodeIndexById.get(id) ?? 0) / PAGE_SIZE);
      this.options.repaint();
    }
    this.#changeCamera({ ...this.currentCamera, target: position, distance: zoom === undefined ? this.currentCamera.distance : this.fittedDistance / this.#safeZoom(zoom) });
    return true;
  }

  #safeZoom(value: number): number {
    const min = finiteRange(this.host.minZoom, 0.1, 0.001, 1000);
    const max = finiteRange(this.host.maxZoom, 8, 0.001, 1000);
    return finiteRange(value, 1, Math.min(min, max), Math.max(min, max));
  }

  private zoom(factor: number): void {
    const zoom = this.#safeZoom(this.fittedDistance / this.currentCamera.distance * factor);
    this.#changeCamera({ ...this.currentCamera, distance: this.fittedDistance / zoom });
  }

  private orbit(yaw: number, pitch: number): void {
    this.#changeCamera({ ...this.currentCamera, yaw: this.currentCamera.yaw + yaw, pitch: this.currentCamera.pitch + pitch });
  }

  #changeCamera(camera: LyraGraphCamera): void {
    this.#pendingInitialFit = false;
    this.#pendingEngineFit = undefined; // the latest camera intent wins over a queued fit
    this.currentCamera = this.#normalizeCamera(camera);
    const engine = this.#activeEngine;
    if (engine && !this.#engineOperation(engine, () => engine.setCamera(this.currentCamera))) return;
    this.builtin?.invalidate();
    this.#notifyCamera = true;
    this.schedule();
  }

  private schedule(): void {
    if (!this.host.isConnected || this.host.view === '2d' || this.frame.pending || (!this.visible && !this.#notifyCamera)) return;
    this.frame.schedule(() => {
      if (!this.host.isConnected || this.host.view === '2d') return;
      if (this.visible) this.draw();
      if (this.#notifyCamera) {
        this.#notifyCamera = false;
        this.options.cameraChanged(this.#normalizeCamera(this.currentCamera));
      }
    });
  }

  private builtinFrame(): GraphBuiltin3dFrame {
    return {
      world: this.world, edges: this.edges, camera: this.currentCamera, viewport: this.viewport(),
      paint: this.paint ??= this.options.paint(this.world, this.edges), fittedDistance: this.fittedDistance,
      selectedNodeIds: this.host.selectedNodeIds, selectedEdgeIds: this.host.selectedEdgeIds,
      dimmedNodeIds: this.host.dimmedNodeIds, dimmedEdgeIds: this.host.dimmedEdgeIds,
      focusNodeId: this.host.focusNodeId, hover: this.hover, nodeLabels: this.host.nodeLabels,
      withEdgeLabels: this.host.withEdgeLabels, edgeLabelMinZoom: this.host.edgeLabelMinZoom,
    };
  }

  private draw(): void {
    if (this.host.view !== '3d') return;
    if (this.selection.renderer === 'webgl') { this.#drawEngine(); return; }
    this.builtin?.draw(this.builtinFrame());
  }

  private hit(clientX: number, clientY: number): SpatialHit | undefined {
    if (this.selection.renderer === 'webgl' && this.#engineSurface) {
      const point = spatialSurfacePoint(this.#engineSurface, clientX, clientY);
      return point ? this.#engineHit(this.engine?.pick?.(point.x, point.y) ?? null) : undefined;
    }
    return this.builtin?.hit(clientX, clientY, this.builtinFrame());
  }

  #cancelHover(): void {
    this.hoverFrame.cancel();
    this.pendingHover = undefined;
  }

  #queueHover(x: number, y: number): void {
    this.pendingHover = { x, y };
    if (this.hoverFrame.pending) return;
    this.hoverFrame.schedule(() => {
      const point = this.pendingHover;
      this.pendingHover = undefined;
      if (point && this.host.isConnected && this.host.view === '3d' && !this.gesture)
        this.#setHover(this.hit(point.x, point.y));
    });
  }

  #setHover(next: SpatialHit | undefined): void {
    if (this.hover?.kind === next?.kind && this.hover?.id === next?.id) return;
    const previous = this.hover; this.hover = next;
    const surface = this.selection.renderer === 'webgl' ? this.#engineSurface : this.canvas;
    if (surface) surface.title = next?.kind === 'node' ? this.options.nodeTooltip(next.node) : next?.kind === 'link' ? this.options.edgeTooltip(next.edge) : '';
    const engine = this.host.engine;
    if (previous) this.options.hover('leave', previous);
    if (next && this.hover === next && this.host.isConnected && this.host.view === '3d' && this.host.engine === engine) {
      this.options.hover('enter', next);
    }
    this.schedule();
  }

  #cancelGesture(): void {
    const gesture = this.gesture;
    this.gesture = undefined;
    if (gesture && this.canvas) releasePointer(this.canvas, gesture.id);
  }

  readonly #enginePointerDown = { capture: true, handleEvent: () => { this.#engineSurface?.focus(); } };
  readonly #enginePointerMove = { capture: true, handleEvent: () => { if (!this.adapter.usingDefaultGl2) this.schedule(); } };
  readonly #pointerDown = (event: PointerEvent): void => {
    if (this.selection.renderer === 'webgl') return;
    if (event.button !== 0 || this.gesture) return;
    this.#cancelHover();
    this.canvas?.focus();
    this.gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false, pan: event.shiftKey };
    if (this.canvas) capturePointer(this.canvas, event.pointerId);
    this.#setHover(undefined);
  };
  readonly #pointerMove = (event: PointerEvent): void => {
    if (this.selection.renderer === 'webgl') { this.schedule(); return; }
    const gesture = this.gesture;
    if (!gesture) { this.#queueHover(event.clientX, event.clientY); return; }
    if (gesture.id !== event.pointerId) return;
    gesture.moved ||= Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 5;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    gesture.x = event.clientX; gesture.y = event.clientY;
    if (!gesture.moved) return;
    // A pan moves the content with the pointer, so it works in the canvas's layout pixels.
    const scale = gesture.pan && this.canvas ? layoutScale(this.canvas) : { x: 1, y: 1 };
    if (gesture.pan) this.#changeCamera(this.#panCamera(dx / scale.x, dy / scale.y));
    else this.orbit(dx * 0.008, -dy * 0.008);
  };
  readonly #pointerUp = (event: PointerEvent): void => {
    const gesture = this.gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    this.#cancelGesture();
    if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) <= 5) {
      const hit = this.hit(event.clientX, event.clientY);
      if (hit) this.options.activate(hit, event);
    }
  };
  readonly #pointerCancel = (event: PointerEvent): void => { this.#cancelHover(); if (event.pointerId === this.gesture?.id) this.#cancelGesture(); };
  // The non-passive wheel listener cancels scrolling. Attach only while focused to preserve
  // compositor scrolling elsewhere.
  readonly #armWheel = (event: FocusEvent): void => {
    (event.currentTarget as HTMLElement).addEventListener('wheel', this.wheel, { passive: false });
  };
  readonly #disarmWheel = (event: FocusEvent): void => {
    (event.currentTarget as HTMLElement).removeEventListener('wheel', this.wheel);
  };
  private readonly wheel = (event: WheelEvent): void => {
    const focused = activeElementIn(this.host.shadowRoot);
    if (this.selection.renderer === 'webgl' ? focused !== this.#engineSurface : focused !== this.canvas && !this.gesture) return;
    // Only ever bound as a listener on the canvas or engine surface, so currentTarget is that element.
    const delta = wheelZoomDelta(event, (event.currentTarget as Element).clientHeight);
    // A horizontal swipe carries no zoom and stays with the page.
    if (delta === 0) return;
    event.preventDefault();
    this.zoom(wheelZoomFactor(delta));
  };
  readonly #keyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const isRtl = this.options.direction() === 'rtl';
    const direction = isRtl ? -1 : 1;
    const dx = event.key === 'ArrowRight' ? direction : event.key === 'ArrowLeft' ? -direction : 0;
    const dy = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (dx || dy) {
      event.preventDefault();
      if (event.shiftKey) this.#changeCamera(this.#panCamera(dx * 24, dy * 24));
      else this.orbit(dx * ORBIT_STEP, -dy * ORBIT_STEP);
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault(); this.zoom(event.key === '-' ? 1 / 1.2 : 1.2);
    } else if (event.key === 'Home') { event.preventDefault(); this.fit(); }
    else if (event.key === 'Escape') this.options.clearSelection();
  };

  #changeView(view: '3d' | 'list'): void {
    this.#cancelGesture();
    if (view === '3d') { this.#contextFailed = false; this.selection.prefer(this.preference); this.fallback = undefined; }
    this.host.view = view;
    this.options.repaint();
    this.#focusAfterViewChange = true;
    this.options.viewChanged();
  }

  #changePage(delta: number): void {
    this.page = Math.max(0, Math.min(Math.ceil(this.itemCount / PAGE_SIZE) - 1, this.page + delta));
    this.#focusAfterViewChange = true;
    this.options.repaint();
  }

  #listKeyDown(item: ListItem, event: KeyboardEvent): void {
    if (item.kind !== 'node' || (event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
    // Match 2D activation. Ignore claimed, composing or Alt presses and allow Ctrl/Meta only for
    // multiselect.
    if (isHandledOrComposingKey(event) || event.altKey) return;
    if (this.host.selectionMode !== 'multiple' && (event.ctrlKey || event.metaKey)) return;
    const time = this.host.ownerDocument.defaultView?.performance.now() ?? 0;
    if (this.#lastKeyActivation?.id === item.node.id && time - this.#lastKeyActivation.time <= 500) {
      this.#lastKeyActivation = undefined;
      this.options.expand(item.node.id);
    } else this.#lastKeyActivation = { id: item.node.id, time };
  }

  #activateItem(item: ListItem, event: MouseEvent | KeyboardEvent): void {
    if (item.kind === 'node') this.options.activate({ kind: 'node', id: item.node.id, node: item.node }, event);
    else if (item.kind === 'link') this.options.activate({ kind: 'link', id: graphLinkIdentity(item.edge), edge: item.edge }, event);
    else this.options.community(item.community);
  }

  render(limitNotices: TemplateResult): TemplateResult {
    this.prepare();
    const messages = this.options.messages();
    const customUnavailable = this.host.nodeRenderer != null && !this.#meshFailed && (this.meshUnavailable || this.host.view !== '3d' || this.selection.renderer !== 'webgl');
    const glowUnavailable = this.host.glow === true && (this.glowUnavailable || this.host.view !== '3d' || this.selection.renderer !== 'webgl');
    // Each notice announces its own transition to shown; one never masks or re-triggers the other.
    if (customUnavailable !== this.#customNoticeShown) {
      this.#customNoticeShown = customUnavailable;
      if (this.#noticeMounted && customUnavailable) this.options.afterUpdate(() => { if (this.host.isConnected && this.#customNoticeShown) this.options.effectNotice?.('graphCustomNodesUnavailable'); }, 'graph-effect-notice-custom');
    }
    if (glowUnavailable !== this.#glowNoticeShown) {
      this.#glowNoticeShown = glowUnavailable;
      if (this.#noticeMounted && glowUnavailable) this.options.afterUpdate(() => { if (this.host.isConnected && this.#glowNoticeShown) this.options.effectNotice?.('graphGlowUnavailable'); }, 'graph-effect-notice-glow');
    }
    this.#noticeMounted = true;
    const list = this.host.view === 'list' || this.#contextFailed || this.selection.renderer === 'list';
    const pageItems = this.#pageItems();
    const number = getNumberFormat(this.options.locale());
    const selectedNodes = selectedIds(this.host.selectedNodeIds), selectedEdges = selectedIds(this.host.selectedEdgeIds);
    const button = (action: string, label: string, callback: () => void) => html`<button type="button" part="spatial-control" data-spatial-action=${action} @click=${callback}>${label}</button>`;
    // Match 2D label precedence. With a named host, the surface needs only its purpose.
    const canvasName = this.host.hasAttribute('aria-label')
      ? messages['view3d']
      : this.host.label ?? this.host.accessibleLabel ?? messages['view3d'];
    const instructions = list ? nothing : html`<p part="spatial-instructions" id=${this.#instructionsId}>${messages['instructions']}</p>`;
    const engineSurface = this.selection.renderer === 'webgl';
    return html`<div part="base" class=${list ? 'spatial-base' : 'spatial-base spatial-scene'}>
      <div part="spatial-toolbar" role="group" aria-label=${messages['controls']}>
        <button type="button" part="spatial-control" data-spatial-action="3d" aria-pressed=${String(!list)} @click=${() => this.#changeView('3d')}>${messages['view3d']}</button>
        <button type="button" part="spatial-control" data-spatial-action="list" aria-pressed=${String(list)} @click=${() => this.#changeView('list')}>${messages['viewList']}</button>
        ${!list ? html`${button('fit', messages['fit']!, () => this.fit())}${button('left', messages['left']!, () => this.orbit(-ORBIT_STEP, 0))}${button('right', messages['right']!, () => this.orbit(ORBIT_STEP, 0))}${button('up', messages['up']!, () => this.orbit(0, ORBIT_STEP))}${button('down', messages['down']!, () => this.orbit(0, -ORBIT_STEP))}${button('zoom-in', messages['zoomIn']!, () => this.zoom(1.2))}${button('zoom-out', messages['zoomOut']!, () => this.zoom(1 / 1.2))}` : nothing}
      </div>
      <div class="spatial-notes">${this.#meshFailed ? html`<p part="custom-node-notice">${messages['customError']}</p>` : customUnavailable ? html`<p part="custom-node-notice">${messages['customUnavailable']}</p>` : nothing}
      ${glowUnavailable ? html`<p part="glow-notice">${messages['glowUnavailable']}</p>` : nothing}
      ${this.#contextFailed ? html`<p part="error">${messages['unavailable']}</p>` : nothing}
      ${this.fallback ? html`<p part="engine-notice">${this.options.engineMessage?.(engine3dFallbackNotice(this.fallback).reason)} ${this.options.engineMessage?.(engine3dFallbackNotice(this.fallback).showing)}</p>` : nothing}
      ${this.#enginePending ? html`<p part="loading">${this.options.engineMessage?.('engine3dLoading')}</p>` : nothing}
      ${engineSurface ? nothing : instructions}</div>
      ${this.host.view === '3d' && this.preference === 'webgl' ? html`<div data-webgl-host part="spatial-canvas" class="webgl-surface" ?hidden=${this.selection.renderer !== 'webgl'} tabindex="0" role="application" aria-roledescription=${messages['view3d']}
        aria-label=${canvasName} aria-describedby=${this.#instructionsId} @keydown=${this.#keyDown} @focusin=${this.#armWheel} @focusout=${this.#disarmWheel} @pointermove=${this.#enginePointerMove}
        @pointerdown=${this.#enginePointerDown}><canvas data-graph-labels aria-hidden="true"></canvas></div>` : nothing}
      ${list ? html`<div part="spatial-list" tabindex="-1" @keydown=${(event: KeyboardEvent) => { if (event.key === 'Escape') this.options.clearSelection(); }}>
        <ul aria-label=${messages['dataList']}>
          ${pageItems.map((item, index) => {
            const id = item.kind === 'node' ? item.node.id : item.kind === 'link' ? graphLinkIdentity(item.edge) : item.community.id;
            const selected = item.kind === 'node' ? selectedNodes.has(id) : item.kind === 'link' ? selectedEdges.has(id) : false;
            const text = item.kind === 'node' ? this.options.nodeText(item.node) : item.kind === 'link' ? this.options.edgeText(item.edge) : this.options.communityText({ label: ownGraphText(item.community, 'label') ?? id, count: number.format(this.#communityCounts.get(id) ?? 0) });
            return html`<li aria-posinset=${this.page * PAGE_SIZE + index + 1} aria-setsize=${this.itemCount}><button type="button" part="spatial-list-item" data-node-id=${item.kind === 'node' ? id : nothing}
              aria-pressed=${item.kind !== 'community' && this.host.selectionMode !== 'none' ? String(selected) : nothing}
              aria-current=${item.kind !== 'community' && this.host.selectionMode === 'none' && selected ? 'true' : nothing}
              @keydown=${(event: KeyboardEvent) => this.#listKeyDown(item, event)} @click=${(event: MouseEvent) => this.#activateItem(item, event)} @dblclick=${() => { if (item.kind === 'node') this.options.expand(id); }}
            >${text}</button></li>`;
          })}
        </ul>
        ${!this.itemCount ? html`<p part="empty">${messages['noData']}</p>` : nothing}
        <p part="spatial-page-count">${this.options.pageText({ page: number.format(this.page + 1), pages: number.format(Math.max(1, Math.ceil(this.itemCount / PAGE_SIZE))), total: number.format(this.itemCount) })}</p>
        <div part="spatial-pagination">
          <button type="button" part="spatial-control" data-spatial-action="previous" ?disabled=${this.page === 0} @click=${() => this.#changePage(-1)}>${messages['previous']}</button>
          <button type="button" part="spatial-control" data-spatial-action="next" ?disabled=${(this.page + 1) * PAGE_SIZE >= this.itemCount} @click=${() => this.#changePage(1)}>${messages['next']}</button>
        </div>
      </div>` : html`${!engineSurface ? html`<canvas part="spatial-canvas" tabindex="0" role="application" aria-roledescription=${messages['view3d']} aria-label=${canvasName}
          aria-describedby=${this.#instructionsId} @pointerdown=${this.#pointerDown} @pointermove=${this.#pointerMove} @pointerup=${this.#pointerUp}
          @pointercancel=${this.#pointerCancel} @lostpointercapture=${this.#pointerCancel} @pointerleave=${() => { if (!this.gesture) { this.#cancelHover(); this.#setHover(undefined); } }}
          @focusin=${this.#armWheel} @focusout=${this.#disarmWheel} @keydown=${this.#keyDown} @dblclick=${(event: MouseEvent) => { const hit = this.hit(event.clientX, event.clientY); if (hit?.kind === 'node') this.options.expand(hit.id); }}
        ></canvas>` : nothing}`}
      <div class="spatial-notes">${engineSurface ? instructions : nothing}
        ${!list && !(this.#columnScene?.data.nodeCount ?? this.world.length) ? html`<p part="empty">${messages['noData']}</p>` : nothing}
        ${limitNotices}</div>
    </div>`;
  }
}
