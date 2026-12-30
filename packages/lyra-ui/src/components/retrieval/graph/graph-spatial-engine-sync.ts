import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { getOwnDataDescriptor, readOwnDataValue } from '../../../internal/data-descriptors.js';
import {
  Engine3dSelection,
  type Engine3dFallbackDetail,
  type Engine3dFallbackReason,
} from '../../../internal/engine-3d.js';
import { observeAncestorFences } from '../../../internal/engine-admission.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { isErrorLike } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { yieldViewerTask } from '../../../internal/resource-loader.js';
import { GraphEngineAdapter, type GraphComponentEngine } from './graph-engine-adapter.js';
import type { GraphEngineColumns } from './graph-engine-columns.js';
import {
  graphLinkIdentity,
  type LyraGraphCamera,
  type LyraGraphEdge,
  type LyraGraphPosition,
  type NormalizedGraphModel,
} from './graph-model.js';
import type {
  admitGraphNodeRenderer,
  LyraGraphNodeMesh,
  LyraGraphNodeRenderErrorDetail,
} from './graph-node-renderer.js';
import type {
  GraphBuiltin3dPaint,
  SpatialHit,
  SpatialViewport,
  SpatialWorldNode,
} from './graph-spatial-camera.js';
import type {
  GraphEngineColumnScene,
  GraphSpatialHost,
  GraphSpatialOptions,
} from './graph-spatial-columns.js';
import { drawSpatialEngineLabels } from './graph-spatial-labels.js';
import { graphPositionValue } from './graph-spatial-model.js';
import { graphWebglCamera, graphWebglData } from './graph-webgl-engine.js';

function isNodeRendererError(error: unknown): error is Error & {
  readonly reason: LyraGraphNodeRenderErrorDetail['reason'];
  readonly nodeId?: string;
} {
  if (!isErrorLike(error) || error.name !== 'GraphNodeRendererError') return false;
  const reason = (error as { reason?: unknown }).reason;
  return reason === 'callback' || reason === 'invalid' || reason === 'budget';
}

function buildSpatialColumnData(
  scene: GraphEngineColumnScene,
  columns: GraphEngineColumns,
  paint: GraphBuiltin3dPaint,
  palette: readonly string[],
  nodeLabels: string | undefined,
  rgba: (value: string) => readonly [number, number, number, number],
) {
  const data = scene.data;
  const colors = new Float32Array(data.nodeCount * 4);
  const edges = new Float32Array(data.source.length * 4);
  // Resolve each palette entry once; the row loops below can span hundreds of thousands of items.
  const tuples = palette.map((color) => rgba(color));
  for (let row = 0; row < data.nodeCount; row++) {
    colors.set(tuples[(data.categories?.[row] ?? 0) % tuples.length]!, row * 4);
  }
  for (let row = 0; row < data.source.length; row++) {
    edges.set(tuples[(data.edgeCategories?.[row] ?? 0) % tuples.length]!, row * 4);
  }
  const labelLimit = Math.min(256, Math.floor((4 * 1024 * 1024) / Math.max(1, data.nodeCount)));
  const labels =
    data.labels ?? Array.from(scene.nodeRows, (row) => columns.columns.ids[row]!.slice(0, labelLimit));
  return {
    ...data,
    labels,
    nodeLabels:
      nodeLabels === 'always' ? ('always' as const) : nodeLabels === 'none' ? ('none' as const) : ('zoom' as const),
    withEdgeLabels: false,
    spatialAppearance: {
      ...data.spatialAppearance,
      edgeCurvatures: data.edgeCurvature,
      nodeColors: colors,
      edgeColors: edges,
      dimmedOpacity: paint.dimmedOpacity,
    },
  };
}

/** The scheduler's pending promise retains only cancellation authority, never a graph scene. */
function yieldGraphNodeRendererTask(view: Window | null, signal: AbortSignal): Promise<void> {
  return yieldViewerTask(view, () => !signal.aborted);
}

/** The rows of one graph as its engine counts them: the nodes, then the edges. */
export interface SpatialRows {
  readonly nodeCount: number;
  item(index: number): SpatialHit | undefined;
}

export interface SpatialEngineSyncHooks {
  readonly preference: () => string | undefined;
  readonly visible: () => boolean;
  readonly setVisible: (value: boolean) => void;
  readonly visibilityReported: () => boolean;
  readonly columns: () => GraphEngineColumns | undefined;
  readonly columnScene: () => GraphEngineColumnScene | undefined;
  readonly rows: () => SpatialRows;
  readonly present: (hit: SpatialHit | undefined) => SpatialHit | undefined;
  readonly source: () => NormalizedGraphModel | undefined;
  readonly hiddenTypes: () => readonly string[] | undefined;
  readonly world: () => SpatialWorldNode[];
  readonly worldById: () => Map<string, SpatialWorldNode>;
  readonly nodeIndexById: () => Map<string, number>;
  readonly edges: () => readonly LyraGraphEdge[];
  readonly currentCamera: () => LyraGraphCamera;
  readonly setCurrentCamera: (camera: LyraGraphCamera) => void;
  readonly fittedDistance: () => number;
  readonly setFittedDistance: (distance: number) => void;
  readonly cameraInitialized: () => boolean;
  readonly setCameraInitialized: (value: boolean) => void;
  readonly pendingInitialFit: () => boolean;
  readonly setPendingInitialFit: (value: boolean) => void;
  readonly notifyCamera: () => void;
  readonly normalizeCamera: (value: unknown) => LyraGraphCamera;
  readonly viewport: () => SpatialViewport;
  readonly ensurePaint: () => GraphBuiltin3dPaint;
  readonly hover: () => SpatialHit | undefined;
  readonly setHover: (next: SpatialHit | undefined) => void;
  readonly invalidateBuiltin: () => void;
  readonly schedule: () => void;
  readonly fit: (padding?: number) => void;
  readonly admitNodeRenderer: (
    ...args: Parameters<typeof admitGraphNodeRenderer>
  ) => ReturnType<typeof admitGraphNodeRenderer>;
}

/**
 * Coordinates the optional WebGL 3D companion lifecycle, scene/state/style synchronization,
 * custom node mesh admission, glow capability gating, and WebGL-backed coordinate queries.
 */
export class GraphSpatialEngineSync {
  readonly selection = new Engine3dSelection(true);
  readonly adapter: GraphEngineAdapter;
  engine?: GraphComponentEngine;
  engineSurface?: HTMLElement;
  enginePending = false;
  engineEpoch = 0;
  engineDataKey?: object;
  /** Rows of the data the engine holds, and of the data its canvas shows. */
  #engineRows?: SpatialRows;
  #shownRows?: SpatialRows;
  #reportsDraw = false;
  readonly #shownFrame: OwnedFrame;
  fallback?: Engine3dFallbackDetail;
  pendingEngineFit?: { readonly padding: number | undefined };
  meshFailed = false;
  meshUnavailable = false;
  glowUnavailable = false;
  #meshKey?: object;
  #meshRenderer: unknown;
  #meshEpoch = 0;
  #meshPending = false;
  #meshAbort?: AbortController;
  #meshTask?: Promise<void>;
  #meshNext?: () => Promise<void> | undefined;
  #meshes?: readonly (LyraGraphNodeMesh | null)[];
  #meshAppliedEngine?: GraphComponentEngine;
  #glowEngine?: GraphComponentEngine;
  #glowRequested?: boolean;
  #glowEpoch = 0;
  #releaseFences?: () => void;
  #engineRevision = -1;
  #enginePaintKey?: object;
  #engineStyleKey = '';
  #engineSizeKey = '';
  #stateInputs?: readonly unknown[];
  #edgeRowsKey?: object;
  readonly #edgeRows = new Map<string, number>();
  #pendingFallbacks: { detail: Engine3dFallbackDetail; epoch: number }[] = [];
  readonly #rgbaCache = new Map<string, readonly [number, number, number, number]>();

  constructor(
    private readonly host: GraphSpatialHost,
    private readonly options: GraphSpatialOptions,
    private readonly hooks: SpatialEngineSyncHooks,
  ) {
    this.adapter = new GraphEngineAdapter(options.engineServices);
    this.#shownFrame = new OwnedFrame(host);
  }

  /**
   * During context loss only restoration may drive the companion. The builtin renderer owns the
   * surface.
   */
  get activeEngine(): GraphComponentEngine | undefined {
    return this.selection.renderer === 'webgl' ? this.engine : undefined;
  }

  get usingDefaultGl2(): boolean {
    return this.adapter.usingDefaultGl2;
  }

  clearRgbaCache(): void {
    this.#rgbaCache.clear();
  }

  /** Whether WebGL is the renderer but its companion does not hold the current scene yet, because
   *  it is absent, still loading or one push behind. */
  enginePendingScene(): boolean {
    return (
      this.selection.renderer === 'webgl' &&
      (!this.engine || this.engineDataKey !== (this.hooks.columnScene() ?? this.hooks.world()))
    );
  }

  /** The present item for an engine row. A click or lookup also needs the canvas to show the same item
   *  in that row, because the engine can receive new data before it draws them. The engine counts in
   *  the new data, so an edge has another index in the shown data when the number of nodes changed. */
  engineHit(index: number | null, click = false): SpatialHit | undefined {
    if (index === null || !Number.isInteger(index) || index < 0) return undefined;
    const rows = this.#engineRows, before = this.#shownRows;
    if (click && this.#reportsDraw && !before) return undefined;
    const hit = rows?.item(index);
    const shown = click && rows && before
      ? before.item(index < rows.nodeCount ? index : index - rows.nodeCount + before.nodeCount)
      : hit;
    return shown?.id === hit?.id && shown?.kind === hit?.kind ? this.hooks.present(shown) : undefined;
  }

  /** A hidden companion cannot retire its previous scene until it draws. Reopen on reveal
   *  with the current camera and data, including when a new push is still waiting for its frame. */
  dropReplaced(): void {
    const key = this.hooks.columnScene() ?? this.hooks.world();
    const waiting = this.#shownRows && this.#shownRows !== this.#engineRows;
    if (this.#engineRows && (this.engineDataKey !== key || waiting)) {
      this.#closeRetainedEngine();
      this.#clearMeshes();
      const labels = this.engineSurface?.querySelector<HTMLCanvasElement>('[data-graph-labels]');
      if (labels) labels.width = labels.height = 0;
      // Disposing a lost context also retires its restore callback. Show the preferred
      // surface again so visibility can admit a fresh companion with the current camera.
      if (this.selection.restore()) {
        this.fallback = undefined;
        this.options.afterUpdate(() => this.options.repaint(), 'graph-engine-loading');
      }
      // Re-arm ancestor observation for surfaces hidden by author styles.
      this.ensureEngine();
    } else if (this.#meshKey && this.#meshKey !== key) {
      this.#clearMeshes();
    }
  }

  snapshotEnginePositions(engine = this.engine): void {
    const world = this.hooks.world();
    if (!engine || this.hooks.columnScene() || this.engineDataKey !== world) return;
    const epoch = this.engineEpoch;
    const worldById = this.hooks.worldById();
    try {
      for (let row = 0; row < world.length; row++) {
        // Accept only own finite coordinates and clamp like authored positions. Retain the last
        // point otherwise.
        const position = graphPositionValue(engine.positionOf?.(row));
        if (epoch !== this.engineEpoch || world !== this.hooks.world()) return;
        if (!position) continue;
        const entry = { ...world[row]!, position };
        if (epoch !== this.engineEpoch || world !== this.hooks.world()) return;
        world[row] = entry;
        worldById.set(entry.node.id, entry);
      }
    } catch {
      /* Keep the last known positions when a retiring renderer cannot supply them. */
    }
    this.hooks.invalidateBuiltin();
  }

  closeEngine(): void {
    const engine = this.engine;
    this.engineEpoch++;
    this.enginePending = false;
    this.engine = undefined;
    this.snapshotEnginePositions(engine);
    this.#meshAbort?.abort();
    this.#meshAbort = undefined;
    this.#meshNext = undefined;
    this.#meshEpoch++;
    if (this.#meshPending || this.meshUnavailable) {
      this.#meshPending = false;
      this.#meshKey = undefined;
      this.meshUnavailable = false;
    }
    this.#meshAppliedEngine = undefined;
    this.#glowEpoch++;
    this.#glowEngine = undefined;
    this.#glowRequested = undefined;
    this.glowUnavailable = false;
    this.#releaseFences?.();
    this.#releaseFences = undefined;
    this.engineDataKey = this.#enginePaintKey = undefined;
    this.#engineRows = this.#shownRows = undefined;
    this.#reportsDraw = false;
    this.#shownFrame.cancel();
    this.#engineStyleKey = this.#engineSizeKey = '';
    this.#stateInputs = undefined;
    this.#edgeRowsKey = undefined;
    this.#edgeRows.clear();
    this.adapter.close();
  }

  #clearMeshes(): void {
    this.#meshes = undefined;
    this.#meshKey = undefined;
    this.#meshRenderer = undefined;
    this.meshFailed = false;
    this.meshUnavailable = false;
  }

  disconnect(): void {
    this.closeEngine();
    this.pendingEngineFit = undefined;
    this.#clearMeshes();
    this.fallback = undefined;
    this.engineSurface = undefined;
    this.#rgbaCache.clear();
  }

  engineOperation(engine: GraphComponentEngine, operation: (current: () => boolean) => void): boolean {
    const epoch = this.engineEpoch;
    const ownerDocument = this.host.ownerDocument;
    const view = this.host.view;
    const preference = this.host.engine;
    const current = () =>
      this.engine === engine &&
      this.engineEpoch === epoch &&
      this.host.ownerDocument === ownerDocument &&
      this.host.isConnected &&
      this.host.view === view &&
      this.host.engine === preference;
    try {
      operation(current);
    } catch {
      if (current()) {
        this.#engineError();
        this.options.repaint();
      }
      return false;
    }
    return current();
  }

  /** A retained engine failure must not demote the active builtin renderer to the list. */
  #engineError(): void {
    if (this.selection.renderer !== 'webgl') {
      this.#closeRetainedEngine();
      return;
    }
    this.closeEngine();
    this.failEngine('error');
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

  failEngine(reason: Engine3dFallbackReason): void {
    this.snapshotEnginePositions();
    const detail = this.selection.fail(reason);
    if (!detail) return;
    this.fallback = detail;
    this.hooks.setHover(undefined);
    // A fit still waiting on the companion's data is owed to the renderer that replaces it.
    const queued = this.pendingEngineFit;
    if (queued) {
      this.pendingEngineFit = undefined;
      this.hooks.fit(queued.padding);
    }
    this.#pendingFallbacks.push({ detail, epoch: this.engineEpoch });
    this.options.afterUpdate(() => {
      const pending = this.#pendingFallbacks;
      this.#pendingFallbacks = [];
      for (const entry of pending) {
        if (!this.host.isConnected || entry.epoch !== this.engineEpoch) continue;
        this.options.engineFallback?.(entry.detail);
      }
      if (this.host.isConnected) this.options.repaint();
    }, 'graph-engine-fallback');
  }

  ensureEngine(): void {
    const surface = this.engineSurface;
    if (
      !surface ||
      this.engine ||
      this.enginePending ||
      !this.host.isConnected ||
      this.host.view !== '3d' ||
      this.selection.renderer !== 'webgl'
    ) {
      return;
    }
    if (!this.hooks.visible() || !isAccessibilityVisible(surface)) {
      const view = this.host.ownerDocument.defaultView;
      if (!this.#releaseFences && view?.MutationObserver) {
        const epoch = this.engineEpoch;
        // Observe only the pending surface's composed author fences, never a document subtree.
        this.#releaseFences = observeAncestorFences(surface, () => {
          if (epoch !== this.engineEpoch || this.engineSurface !== surface || !this.host.isConnected) return;
          if (!view.IntersectionObserver) {
            this.hooks.setVisible(surface.clientWidth > 0 && surface.clientHeight > 0);
          }
          this.ensureEngine();
        });
      }
      return;
    }
    this.#releaseFences?.();
    this.#releaseFences = undefined;
    this.enginePending = true;
    const epoch = ++this.engineEpoch;
    const ownerDocument = this.host.ownerDocument;
    const preference = this.host.engine;
    const current = () =>
      epoch === this.engineEpoch &&
      this.engineSurface === surface &&
      this.host.ownerDocument === ownerDocument &&
      this.host.isConnected &&
      this.host.view === '3d' &&
      this.host.engine === preference;
    this.options.afterUpdate(() => this.options.repaint(), 'graph-engine-loading');
    void this.adapter
      .open({
        preference: this.hooks.preference(),
        eligible: !this.options.sourceMode?.(),
        visible: this.hooks.visible(),
        needsThree: this.host.nodeRenderer != null || this.host.glow === true,
        container: surface,
        host: {
          hover: (item) => {
            if (current() && this.selection.renderer === 'webgl') this.hooks.setHover(this.engineHit(item));
          },
          pick: (item, modifiers) => {
            if (!current() || this.selection.renderer !== 'webgl') return;
            const hit = this.engineHit(item, true);
            if (!hit) return;
            if (modifiers.double && hit.kind === 'node') {
              this.options.expand(hit.id);
              return;
            }
            const Mouse = this.host.ownerDocument.defaultView?.MouseEvent;
            if (Mouse) {
              this.options.activate(
                hit,
                new Mouse('click', { ctrlKey: modifiers.ctrl, shiftKey: modifiers.shift }),
              );
            }
          },
          camera: (value) => {
            if (!current() || this.selection.renderer !== 'webgl') return;
            this.hooks.setCurrentCamera(graphWebglCamera(value, this.hooks.currentCamera()));
            this.hooks.notifyCamera();
            this.hooks.schedule();
          },
          lost: (reason) => {
            if (!current()) return;
            if (reason === 'error') this.#engineError();
            else if (this.selection.renderer === 'webgl') this.failEngine(reason);
          },
          restored: () => {
            if (!current() || !this.selection.restore()) return;
            this.fallback = undefined;
            this.#enginePaintKey = undefined;
            // Camera changes made while the builtin renderer stood in never reached this engine.
            const engine = this.engine;
            if (engine && !this.engineOperation(engine, () => engine.setCamera(this.hooks.currentCamera()))) return;
            this.options.repaint();
            this.hooks.schedule();
          },
        },
        failure: (reason) => {
          if (current()) this.failEngine(reason);
        },
      })
      .then((engine) => {
        if (!current()) return;
        this.enginePending = false;
        this.engine = engine ?? undefined;
        if (engine) {
          // A glow load or context restore can skip any number of host frames.
          const subscribe = readOwnDataValue(engine, Symbol.for('@aceshooting/lyra-3d/graph.onDraw'));
          if (!current()) return;
          if (typeof subscribe === 'function') {
            this.#reportsDraw = true;
            subscribe.call(engine, (revision: number) => {
              if (current() && this.engine === engine && revision === this.#engineRevision) {
                this.#shownRows = this.#engineRows;
              }
            });
            if (!current()) return;
          }
          this.#observeMountedEligibility(surface);
          const canvas = surface.querySelector('canvas:not([data-graph-labels])');
          canvas?.setAttribute('aria-hidden', 'true');
          this.drawEngine();
        }
        this.options.repaint();
      })
      .catch(() => {
        if (!current()) return;
        this.closeEngine();
        this.failEngine('error');
        this.options.repaint();
      });
  }

  #spatialEligible(): boolean {
    const surface = this.engineSurface;
    return (
      this.hooks.visible() &&
      this.host.isConnected &&
      this.host.view === '3d' &&
      !!surface &&
      isAccessibilityVisible(surface) &&
      surface.clientWidth > 0 &&
      surface.clientHeight > 0
    );
  }

  syncVisibility(): void {
    const engine = this.activeEngine;
    if (!engine) return;
    if (!this.#spatialEligible()) {
      this.dropReplaced();
      if (engine !== this.engine) return;
      if (this.#meshPending) {
        this.#meshAbort?.abort();
        this.#meshAbort = undefined;
        this.#meshNext = undefined;
        this.#meshEpoch++;
        this.#meshPending = false;
        this.#meshKey = undefined;
      }
      try {
        // Preserve real dimensions during context loss or pending visibility observation.
        // Restoration needs the surface allocation, not a hidden 1x1 buffer.
        if (this.#engineSizeKey !== '0|0' && this.selection.renderer === 'webgl' && this.hooks.visibilityReported()) {
          engine.resize(0, 0);
          this.#engineSizeKey = '0|0';
        }
        this.#syncGlow(engine);
      } catch {
        this.#engineError();
      }
      return;
    }
    this.hooks.schedule();
  }

  #observeMountedEligibility(surface: HTMLElement): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view?.MutationObserver || this.#releaseFences) return;
    const epoch = this.engineEpoch;
    this.#releaseFences = observeAncestorFences(surface, () => {
      if (epoch !== this.engineEpoch || this.engineSurface !== surface || !this.host.isConnected) return;
      if (!view.IntersectionObserver) {
        this.hooks.setVisible(surface.clientWidth > 0 && surface.clientHeight > 0);
      }
      this.syncVisibility();
    });
  }

  #rgba(value: string): readonly [number, number, number, number] {
    const previous = this.#rgbaCache.get(value);
    if (previous) return previous;
    const color = readCanvasRgba(this.host.ownerDocument, value);
    if (!color) throw new Error('Unavailable graph color');
    const [r, g, b, a] = color;
    const result = [r / 255, g / 255, b / 255, a] as const;
    this.#rgbaCache.set(value, result);
    return result;
  }

  #engineState() {
    const columnScene = this.hooks.columnScene();
    const world = this.hooks.world();
    const nodeIndexById = this.hooks.nodeIndexById();
    const nodes = columnScene?.data.nodeCount ?? world.length;
    const nodeRow = (id: string) => (columnScene ? columnScene.nodeIndex(id) : nodeIndexById.get(id));
    const key = columnScene ?? world;
    if (key !== this.#edgeRowsKey) {
      this.#edgeRowsKey = key;
      this.#edgeRows.clear();
      if (columnScene) {
        columnScene.edgeRows.forEach((original, row) =>
          this.#edgeRows.set(`column-edge-${original}`, nodes + row),
        );
      } else {
        this.hooks.edges().forEach((edge, row) => this.#edgeRows.set(graphLinkIdentity(edge), nodes + row));
      }
    }
    const edges = this.#edgeRows;
    const map = (nodeIds: readonly string[], edgeIds: readonly string[]) => {
      const result = new Set<number>();
      for (const id of nodeIds) {
        const row = nodeRow(id);
        if (row !== undefined) result.add(row);
      }
      for (const id of edgeIds) {
        const row = edges.get(id);
        if (row !== undefined) result.add(row);
      }
      return result;
    };
    const hover = this.hooks.hover();
    return {
      selected: map(this.host.selectedNodeIds, this.host.selectedEdgeIds),
      dimmed: map(this.host.dimmedNodeIds, this.host.dimmedEdgeIds),
      focus: this.host.focusNodeId ? nodeRow(this.host.focusNodeId) ?? -1 : -1,
      hover: hover
        ? hover.kind === 'node'
          ? nodeRow(hover.id) ?? -1
          : edges.get(hover.id) ?? -1
        : -1,
    };
  }

  drawEngine(): void {
    const engine = this.engine;
    if (!engine || this.selection.renderer !== 'webgl') return;
    if (!this.#spatialEligible()) {
      this.syncVisibility();
      return;
    }
    // Seamlessly upgrade from the zero-Three.js graph-gl2 default to the full Three.js companion
    // when custom 3D triangle node meshes or Three.js post-processing glow are requested dynamically.
    if (this.adapter.usingDefaultGl2 && (this.host.nodeRenderer != null || this.host.glow === true)) {
      this.closeEngine();
      this.ensureEngine();
      return;
    }
    const paint = this.hooks.ensurePaint();
    const size = this.hooks.viewport();
    const columnScene = this.hooks.columnScene();
    const world = this.hooks.world();
    const edges = this.hooks.edges();
    const key = columnScene ?? world;
    // A graph that was hidden while its engine mounted gets its first data and camera on reveal.
    const initial = this.#engineRows === undefined;
    let pushed = false;
    try {
      if (key !== this.engineDataKey || paint !== this.#enginePaintKey) {
        const input = columnScene
          ? buildSpatialColumnData(
              columnScene,
              this.hooks.columns()!,
              paint,
              this.options.categoryColors(),
              this.host.nodeLabels,
              (color) => this.#rgba(color),
            )
          : graphWebglData(world, edges, paint, (color) => this.#rgba(color));
        if (key !== this.engineDataKey) {
          engine.setData(input, ++this.#engineRevision);
          pushed = true;
          this.#engineRows = this.hooks.rows();
          // graph-gl2 has no draw reports: it draws in the next frame and never runs with glow. Every supported
          // full engine reports its draws. Keep a scheduled frame even on continuous data pushes.
          if (!this.#reportsDraw && !this.#shownFrame.pending) {
            this.#shownFrame.schedule(() => { this.#shownRows = this.#engineRows; });
          }
        } else {
          engine.setAppearance({
            spatialAppearance: {
              ...input.spatialAppearance,
              ...(this.#meshKey === key && this.#meshRenderer === this.host.nodeRenderer && this.#meshes
                ? { nodeMeshes: this.#meshes }
                : {}),
            },
            labels: 'labels' in input ? input.labels : undefined,
            nodeLabels: input.nodeLabels,
            withEdgeLabels: input.withEdgeLabels,
          });
        }
        this.engineDataKey = key;
        this.#enginePaintKey = paint;
      }
      const view = this.host.ownerDocument.defaultView;
      // The host's inherited data-lr-motion scope as well as the OS preference, like every other motion.
      const reducedMotion = prefersReducedMotion(this.host);
      const forcedColors = view?.matchMedia('(forced-colors: active)').matches ?? false;
      const direction = this.options.direction();
      const styleKey = [
        paint.text,
        paint.selected,
        paint.font,
        paint.fontSize,
        view?.devicePixelRatio,
        reducedMotion,
        forcedColors,
        direction,
      ].join('|');
      if (styleKey !== this.#engineStyleKey) {
        this.#engineStyleKey = styleKey;
        engine.setStyle({
          background: 'rgba(0,0,0,0)',
          foreground: paint.text,
          muted: paint.text,
          accent: paint.selected,
          focus: paint.selected,
          palette: [paint.text],
          fontFamily: paint.font,
          fontSize: paint.fontSize,
          devicePixelRatio: view?.devicePixelRatio ?? 1,
          reducedMotion,
          forcedColors,
          direction,
        });
      }
      const hover = this.hooks.hover();
      const stateInputs = [
        key,
        this.host.selectedNodeIds,
        this.host.selectedEdgeIds,
        this.host.dimmedNodeIds,
        this.host.dimmedEdgeIds,
        this.host.focusNodeId,
        hover?.kind,
        hover?.id,
      ];
      if (!this.#stateInputs || stateInputs.some((value, index) => value !== this.#stateInputs![index])) {
        this.#stateInputs = stateInputs;
        engine.setState?.(this.#engineState());
      }
      const sizeKey = `${size.width}|${size.height}`;
      if (sizeKey !== this.#engineSizeKey) {
        this.#engineSizeKey = sizeKey;
        engine.resize(size.width, size.height);
      }
      // Consume initial fit only after the companion receives a nonempty current scene.
      const count = columnScene?.data.nodeCount ?? world.length;
      let cameraChanged = false;
      if (
        (initial || pushed) &&
        count > 0 &&
        !this.host.camera &&
        (!this.hooks.cameraInitialized() || this.hooks.pendingInitialFit())
      ) {
        if (engine.fit) {
          const fitted = graphWebglCamera(engine.fit(), this.hooks.currentCamera());
          this.hooks.setCurrentCamera(fitted);
          this.hooks.setFittedDistance(fitted.distance);
        }
        this.hooks.setCameraInitialized(true);
        this.hooks.setPendingInitialFit(false);
        cameraChanged = true;
      }
      const queued = this.pendingEngineFit;
      if (queued) {
        this.pendingEngineFit = undefined;
        if (engine.fit) {
          const fitted = this.hooks.normalizeCamera(engine.fit(queued.padding));
          this.hooks.setCurrentCamera(fitted);
          this.hooks.setFittedDistance(fitted.distance);
          this.hooks.setPendingInitialFit(false);
          this.hooks.notifyCamera();
          cameraChanged = true;
        }
      }
      if (initial || cameraChanged) engine.setCamera(this.hooks.currentCamera());
      this.#syncCustomNodes(engine, key);
      this.#syncGlow(engine);
      drawSpatialEngineLabels({
        engineSurface: this.engineSurface,
        engine,
        hasColumnScene: columnScene !== undefined,
        usingDefaultGl2: this.adapter.usingDefaultGl2,
        world,
        worldById: this.hooks.worldById(),
        nodeIndexById: this.hooks.nodeIndexById(),
        edges,
        camera: this.hooks.currentCamera(),
        fittedDistance: this.hooks.fittedDistance(),
        nodeLabels: this.host.nodeLabels,
        withEdgeLabels: this.host.withEdgeLabels,
        edgeLabelMinZoom: this.host.edgeLabelMinZoom,
        selectedNodeIds: this.host.selectedNodeIds,
        dimmedNodeIds: this.host.dimmedNodeIds,
        dimmedEdgeIds: this.host.dimmedEdgeIds,
        focusNodeId: this.host.focusNodeId,
        hover: this.hooks.hover(),
        paint,
        size,
      });
    } catch {
      this.closeEngine();
      this.failEngine('error');
    }
  }

  #syncCustomNodes(engine: GraphComponentEngine, key: object): void {
    if (!this.#spatialEligible()) return;
    const renderer = this.host.nodeRenderer;
    if (this.#meshKey === key && this.#meshRenderer === renderer) {
      if (this.#meshAppliedEngine !== engine && !this.#meshPending && !this.meshUnavailable) {
        if (this.#meshes) engine.setNodeMeshes?.(this.#meshes);
        this.#meshAppliedEngine = engine;
      }
      return;
    }
    const hadMeshes = this.#meshes !== undefined;
    const hadNotice = this.meshFailed || this.meshUnavailable;
    this.#meshAbort?.abort();
    this.#meshAbort = undefined;
    this.#meshNext = undefined;
    this.#meshEpoch++;
    this.#meshKey = key;
    this.#meshRenderer = renderer;
    this.#meshes = undefined;
    this.#meshPending = false;
    this.meshFailed = false;
    this.meshUnavailable = false;
    this.#meshAppliedEngine = engine;
    if (hadMeshes && typeof engine.setNodeMeshes === 'function') engine.setNodeMeshes(undefined);
    if (renderer === undefined || renderer === null) {
      if (hadMeshes || hadNotice) this.options.repaint();
      return;
    }
    let capability = false;
    try {
      capability = typeof engine.setNodeMeshes === 'function';
    } catch {
      /* Optional capability is unavailable. */
    }
    if (!capability) {
      this.meshUnavailable = true;
      this.options.repaint();
      return;
    }
    const epoch = this.#meshEpoch;
    const columns = this.hooks.columns();
    const source = this.hooks.source();
    const hidden = this.host.hiddenTypes;
    const preference = this.host.engine;
    const abort = new AbortController();
    this.#meshAbort = abort;
    const current = () =>
      !abort.signal.aborted &&
      epoch === this.#meshEpoch &&
      this.host.engine === preference &&
      this.host.isConnected &&
      this.host.view === '3d' &&
      this.engine === engine &&
      this.selection.renderer === 'webgl' &&
      this.host.nodeRenderer === renderer &&
      this.host.hiddenTypes === hidden &&
      this.#spatialEligible() &&
      !this.options.sourceMode?.() &&
      (columns ? this.options.columns?.() === columns : !this.options.columns?.() && this.options.model() === source);
    const scene = this.hooks.columnScene();
    const world = this.hooks.world();
    const count = scene?.data.nodeCount ?? world.length;
    this.#meshPending = true;
    const start = () => {
      if (!current()) return;
      return this.hooks
        .admitNodeRenderer(
          renderer,
          count,
          (index) => {
            if (scene) return Object.freeze({ id: columns!.columns.ids[scene.nodeRows[index]!]!, index });
            const node = Object.freeze({ ...world[index]!.node });
            return Object.freeze({ id: node.id, index, node });
          },
          current,
          () => yieldGraphNodeRendererTask(this.host.ownerDocument.defaultView, abort.signal),
          abort.signal,
        )
        .then((meshes) => {
          if (!current()) return;
          this.#meshPending = false;
          // A companion can change the renderer while accepting the meshes. Keep the
          // pending geometry owned so the replacement can clear it on its next update.
          this.#meshes = meshes;
          try {
            engine.setNodeMeshes!(meshes);
          } catch (error) {
            if (!current()) return;
            let reason: 'invalid' | 'budget' = 'invalid';
            if (error && typeof error === 'object') {
              const descriptor = Object.getOwnPropertyDescriptor(error, 'reason');
              if (!current()) return;
              if (descriptor && 'value' in descriptor && descriptor.value === 'budget') reason = 'budget';
            }
            const refusal = new Error('Graph node renderer admission failed') as Error & {
              reason: 'invalid' | 'budget';
            };
            refusal.name = 'GraphNodeRendererError';
            refusal.reason = reason;
            throw refusal;
          }
          if (!current()) return;
          this.options.repaint();
        })
        .catch((error: unknown) => {
          if (!current()) return;
          this.#meshPending = false;
          this.#meshes = undefined;
          this.meshFailed = true;
          try {
            engine.setNodeMeshes!(undefined);
          } catch {
            /* Keep the current ordinary scene after refusal. */
          }
          if (!current()) return;
          const detail: LyraGraphNodeRenderErrorDetail = isNodeRendererError(error)
            ? { reason: error.reason, ...(error.nodeId === undefined ? {} : { nodeId: error.nodeId }) }
            : { reason: 'invalid' };
          this.options.afterUpdate(() => {
            if (current()) this.options.nodeRenderError?.(detail);
          }, 'graph-node-render-error');
          this.options.repaint();
        });
    };
    this.#startMeshTask(start);
  }

  #startMeshTask(start: () => Promise<void> | undefined): void {
    this.#meshNext = start;
    if (this.#meshTask) return;
    const next = this.#meshNext;
    this.#meshNext = undefined;
    const task = Promise.resolve(next());
    this.#meshTask = task;
    void task.then(() => {
      if (this.#meshTask !== task) return;
      this.#meshTask = undefined;
      const pending = this.#meshNext;
      if (pending) this.#startMeshTask(pending);
    });
  }

  #syncGlow(engine: GraphComponentEngine): void {
    const preference = this.host.glow === true;
    const enabled = preference && this.#spatialEligible();
    if (this.#glowEngine === engine && this.#glowRequested === enabled) return;
    if (!enabled && this.#glowEngine !== engine) {
      this.glowUnavailable = false;
      return;
    }
    const epoch = ++this.#glowEpoch;
    this.#glowEngine = engine;
    this.#glowRequested = enabled;
    this.glowUnavailable = false;
    let capability = false;
    try {
      capability = typeof engine.setGlow === 'function';
    } catch {
      /* Optional capability is unavailable. */
    }
    if (!capability) {
      this.glowUnavailable = enabled;
      this.options.repaint();
      return;
    }
    // Context loss switches renderers before the next render hides the surface. Judge failures
    // by the active engine.
    const current = () =>
      epoch === this.#glowEpoch &&
      this.host.isConnected &&
      this.activeEngine === engine &&
      this.host.view === '3d' &&
      (this.host.glow === true) === preference &&
      (preference && this.#spatialEligible()) === enabled;
    if (!current()) return;
    let pending: Promise<void>;
    try {
      pending = engine.setGlow!(enabled);
    } catch {
      if (current()) {
        this.#engineError();
        this.options.repaint();
      }
      return;
    }
    void Promise.resolve(pending)
      .then(() => {
        if (current()) this.options.repaint();
      })
      .catch(() => {
        if (!current()) return;
        this.#engineError();
        this.options.repaint();
      });
  }

  #engineQueryCurrent(): () => boolean {
    const engine = this.engine;
    const surface = this.engineSurface;
    const columnScene = this.hooks.columnScene();
    const key = columnScene ?? this.hooks.world();
    const columns = this.hooks.columns();
    const source = this.hooks.source();
    const hidden = this.hooks.hiddenTypes();
    const ownerDocument = this.host.ownerDocument;
    return () =>
      this.host.isConnected &&
      this.host.ownerDocument === ownerDocument &&
      this.host.view === '3d' &&
      this.host.engine === 'webgl' &&
      this.selection.renderer === 'webgl' &&
      this.engine === engine &&
      this.engineSurface === surface &&
      this.engineDataKey === key &&
      this.host.hiddenTypes === hidden &&
      !this.options.sourceMode?.() &&
      (columns ? this.options.columns?.() === columns : !this.options.columns?.() && this.options.model() === source);
  }

  positionOf(row: number): { readonly hit: boolean; readonly value?: LyraGraphPosition } {
    if (
      this.host.view !== '3d' ||
      this.engineDataKey !== (this.hooks.columnScene() ?? this.hooks.world()) ||
      this.selection.renderer !== 'webgl'
    ) {
      return { hit: false };
    }
    const current = this.#engineQueryCurrent();
    if (!current()) return { hit: true, value: undefined };
    try {
      const point = this.engine?.positionOf?.(row);
      if (!current()) return { hit: true, value: undefined };
      if (point !== undefined && point !== null) {
        const validated = { x: 0, y: 0, z: 0 };
        for (const axis of ['x', 'y', 'z'] as const) {
          const coordinate = getOwnDataDescriptor(point, axis);
          if (
            !current() ||
            typeof coordinate !== 'object' ||
            typeof coordinate.value !== 'number' ||
            !Number.isFinite(coordinate.value)
          ) {
            return { hit: true, value: undefined };
          }
          validated[axis] = coordinate.value;
        }
        return { hit: true, value: Object.freeze(validated) };
      }
    } catch {
      return { hit: true, value: undefined };
    }
    return { hit: false };
  }

  screenPositionOf(id: string): { x: number; y: number } | undefined {
    const engine = this.engine;
    const surface = this.engineSurface;
    const current = this.#engineQueryCurrent();
    if (!surface || !current()) return undefined;
    const row = this.hooks.columnScene()?.nodeIndex(id) ?? this.hooks.nodeIndexById().get(id);
    if (row === undefined) return undefined;
    try {
      const point = engine?.project?.(row);
      if (!point || !current()) return undefined;
      const x = getOwnDataDescriptor(point, 'x');
      if (!current()) return undefined;
      const y = getOwnDataDescriptor(point, 'y');
      if (!current()) return undefined;
      if (
        typeof x !== 'object' ||
        typeof y !== 'object' ||
        typeof x.value !== 'number' ||
        typeof y.value !== 'number' ||
        !Number.isFinite(x.value) ||
        !Number.isFinite(y.value)
      ) {
        return undefined;
      }
      const bounds = surface.getBoundingClientRect();
      if (!current() || !(bounds.width > 0) || !(bounds.height > 0)) return undefined;
      const host = this.host.getBoundingClientRect();
      if (!current()) return undefined;
      // The engine projects into the surface's layout pixels; the result is visual pixels.
      const scale = layoutScale(surface);
      if (!current()) return undefined;
      const visual = {
        x: bounds.left - host.left + x.value * scale.x,
        y: bounds.top - host.top + y.value * scale.y,
      };
      return current() && Number.isFinite(visual.x) && Number.isFinite(visual.y) ? visual : undefined;
    } catch {
      return undefined;
    }
  }
}
