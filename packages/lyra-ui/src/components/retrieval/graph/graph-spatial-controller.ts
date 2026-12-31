import { OwnedFrame } from '../../../internal/owned-timer.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { activeElementIn } from '../../../internal/active-element.js';
import {
  isHandledOrComposingKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { graphChunks } from './graph-chunks.js';
import type { admitGraphNodeRenderer } from './graph-node-renderer.js';
import type { GraphEngineColumns } from './graph-engine-columns.js';
import {
  buildSpatialWorldScene,
  createSpatialControllerOptions,
  graphEngineColumnScene,
  type GraphEngineColumnScene,
  type GraphSpatialHost,
  type GraphSpatialOptions,
  type SpatialListItem,
} from './graph-spatial-columns.js';
import { graphWebglCamera } from './graph-webgl-engine.js';
import type { TemplateResult } from 'lit';
import { finiteRange } from '../../../internal/numbers.js';
import { nextId } from '../../../internal/a11y.js';
import {
  graphLinkIdentity,
  type LyraGraphCamera,
  type LyraGraphEdge,
  type LyraGraphPosition,
  type NormalizedGraphModel,
} from './graph-model.js';
import {
  normalizeGraphCamera,
  spatialNodePosition,
} from './graph-spatial-model.js';
import {
  fittedGraphCamera,
  panGraphCamera,
  projectSpatialPoint,
  spatialSurfacePoint,
  zoomGraphCameraAt,
  type GraphBuiltin3dFrame,
  type GraphBuiltin3dPaint,
  type SpatialHit,
  type SpatialViewport,
  type SpatialWorldNode,
} from './graph-spatial-camera.js';
import type { GraphBuiltin3dEngine } from './graph-builtin-3d-engine.js';
import { watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { makeScrollRegionFocusable, type ScrollRegionHandle } from '../../../internal/scroll-region.js';
import { wheelZoomDelta, wheelZoomFactor } from '../../../internal/wheel-zoom.js';
import { GraphSpatialEngineSync, type SpatialRows } from './graph-spatial-engine-sync.js';
import {
  renderGraphSpatial,
  SPATIAL_ORBIT_STEP,
  SPATIAL_PAGE_SIZE,
} from './graph-spatial-render.js';

export type { GraphSpatialHost, GraphSpatialOptions } from './graph-spatial-columns.js';

const COLUMN_EDGE = 'column-edge-';

/** Owns only the opt-in spatial/list branches. It never starts a force simulation or binds d3. */
export class GraphSpatialController {
  readonly #engineSync: GraphSpatialEngineSync;
  #customNoticeShown = false;
  #glowNoticeShown = false;
  #noticeMounted = false;
  #stopDpr?: () => void;
  #observedSurface?: HTMLElement;
  private preference?: string;
  private columns?: GraphEngineColumns;
  #columnScene?: GraphEngineColumnScene;
  private world: SpatialWorldNode[] = [];
  private edges: readonly LyraGraphEdge[] = [];
  private items: SpatialListItem[] = [];
  #communityCounts = new Map<string, number>();
  #worldById = new Map<string, SpatialWorldNode>();
  #nodeIndexById = new Map<string, number>();
  private source?: NormalizedGraphModel;
  private hiddenTypes?: readonly string[];
  #authoredCamera?: LyraGraphCamera;
  private currentCamera: LyraGraphCamera = normalizeGraphCamera(undefined, {
    yaw: 0,
    pitch: 0,
    distance: 500,
    target: { x: 0, y: 0, z: 0 },
  });
  private fittedDistance = 500;
  #cameraInitialized = false;
  #pendingInitialFit = false;
  private canvas?: HTMLCanvasElement;
  private context?: CanvasRenderingContext2D;
  private builtin?: GraphBuiltin3dEngine;
  /** What the canvas shows. New data replaces the scene at once, but the picture a frame later. */
  #drawn?: Pick<GraphBuiltin3dFrame, 'world' | 'edges'> & Partial<Pick<GraphBuiltin3dFrame, 'paint'>>;
  #builtinCtor?: typeof GraphBuiltin3dEngine;
  #builtinLoad?: Promise<void>;
  #builtinEpoch = 0;
  private readonly hoverFrame: OwnedFrame;
  private pendingHover?: { x: number; y: number };
  private paint?: GraphBuiltin3dPaint;
  private resize?: ResizeObserver;
  private intersection?: IntersectionObserver;
  private visible = true;
  /** False between observing a surface and its first intersection report. */
  #visibilityReported = true;
  private readonly frame: OwnedFrame;
  #notifyCamera = false;
  #contextFailed = false;
  private page = 0;
  #focusAfterViewChange = false;
  /** The list row that had focus before a render. Its element follows its record. */
  #focusedRow?: HTMLElement;
  private hover?: SpatialHit;
  private gesture?: {
    readonly id: number;
    readonly startX: number;
    readonly startY: number;
    x: number;
    y: number;
    moved: boolean;
    readonly pan: boolean;
  };
  #lastKeyActivation?: { readonly id: string; readonly time: number };
  readonly #instructionsId = nextId('graph-spatial-instructions');
  /** Text groups around the surface, each a keyboard scroll stop only while it overflows. */
  readonly #noteRegions = new Map<HTMLElement, ScrollRegionHandle>();

  constructor(
    private readonly host: GraphSpatialHost,
    private readonly options: GraphSpatialOptions,
  ) {
    this.frame = new OwnedFrame(host);
    this.hoverFrame = new OwnedFrame(host);
    this.#engineSync = new GraphSpatialEngineSync(host, options, {
      preference: () => this.preference,
      visible: () => this.#canDraw,
      setVisible: (value) => { this.visible = value; },
      visibilityReported: () => this.#visibilityReported,
      columns: () => this.columns,
      columnScene: () => this.#columnScene,
      rows: () => this.#rows(),
      present: (hit) => this.#present(hit),
      source: () => this.source,
      hiddenTypes: () => this.hiddenTypes,
      world: () => this.world,
      worldById: () => this.#worldById,
      nodeIndexById: () => this.#nodeIndexById,
      edges: () => this.edges,
      currentCamera: () => this.currentCamera,
      setCurrentCamera: (camera) => { this.currentCamera = camera; },
      fittedDistance: () => this.fittedDistance,
      setFittedDistance: (distance) => { this.fittedDistance = distance; },
      cameraInitialized: () => this.#cameraInitialized,
      setCameraInitialized: (value) => { this.#cameraInitialized = value; },
      pendingInitialFit: () => this.#pendingInitialFit,
      setPendingInitialFit: (value) => { this.#pendingInitialFit = value; },
      notifyCamera: () => { this.#notifyCamera = true; },
      normalizeCamera: (value) => this.#normalizeCamera(value),
      viewport: () => this.viewport(),
      ensurePaint: () => (this.paint ??= this.options.paint(this.world, this.edges)),
      hover: () => this.hover,
      setHover: (next) => this.#setHover(next),
      invalidateBuiltin: () => this.builtin?.invalidate(),
      schedule: () => this.schedule(),
      fit: (padding) => this.fit(padding),
      admitNodeRenderer: (...args) => this.admitNodeRenderer(...args),
    });
  }

  static readonly createOptions = createSpatialControllerOptions;

  pendingLoad(): Promise<void> | undefined {
    return this.host.view === '3d' && this.#engineSync.selection.renderer !== 'webgl'
      ? this.#builtinLoad
      : undefined;
  }

  #ensureBuiltinEngine(): void {
    if (
      this.#builtinCtor ||
      this.#builtinLoad ||
      !this.host.isConnected ||
      this.host.view !== '3d' ||
      this.#engineSync.selection.renderer === 'webgl'
    ) {
      return;
    }
    const epoch = ++this.#builtinEpoch;
    const pending = graphChunks
      .builtin3d()
      .then(({ GraphBuiltin3dEngine }) => {
        this.#builtinCtor = GraphBuiltin3dEngine;
        if (
          epoch !== this.#builtinEpoch ||
          !this.host.isConnected ||
          this.host.view !== '3d' ||
          this.#engineSync.selection.renderer === 'webgl'
        ) {
          return;
        }
        if (this.canvas && this.context && !this.builtin) {
          this.builtin = new GraphBuiltin3dEngine(this.canvas, this.context);
          this.schedule();
        }
      }, () => {
        if (epoch !== this.#builtinEpoch || !this.host.isConnected || this.host.view !== '3d' || this.#contextFailed) return;
        // The items stay reachable in the list; its 3D button asks for the drawing code again.
        this.#contextFailed = true;
        this.#engineSync.failEngine('unavailable');
        this.options.unavailable();
        this.options.repaint();
      })
      .finally(() => {
        if (this.#builtinLoad === pending) this.#builtinLoad = undefined;
      });
    this.#builtinLoad = pending;
  }

  private get itemCount(): number {
    return this.#columnScene?.itemCount ?? this.items.length;
  }

  /** Reads engine rows of the present graph, also once newer data replaced it. */
  #rows(): SpatialRows {
    const { world, edges, columns } = this, scene = this.#columnScene;
    return {
      nodeCount: (scene?.nodeRows ?? world).length,
      item: (index) => {
        const item: SpatialListItem | undefined = scene ? this.#columnItem(index, scene, columns)
          : world[index] ? { kind: 'node', node: world[index].node }
          : edges[index - world.length] && { kind: 'link', edge: edges[index - world.length]! };
        if (item?.kind === 'node') return { kind: 'node', id: item.node.id, node: item.node };
        return item?.kind === 'link' ? { kind: 'link', id: graphLinkIdentity(item.edge), edge: item.edge } : undefined;
      },
    };
  }

  #columnItem(index: number, scene = this.#columnScene, columns = this.columns): SpatialListItem | undefined {
    const item = scene?.item(index);
    if (!item) return undefined;
    if (item.kind === 'node') {
      return {
        kind: 'node',
        node: {
          id: item.id,
          label: item.label,
          type: columns?.columns.category
            ? columns.columns.categories?.[columns.columns.category[item.row]!]
            : undefined,
        },
      };
    }
    return { kind: 'link', edge: { id: `${COLUMN_EDGE}${item.row}`, source: item.source, target: item.target } };
  }

  #pageItems(): SpatialListItem[] {
    if (!this.#columnScene) {
      return this.items.slice(this.page * SPATIAL_PAGE_SIZE, (this.page + 1) * SPATIAL_PAGE_SIZE);
    }
    const result: SpatialListItem[] = [];
    for (
      let i = this.page * SPATIAL_PAGE_SIZE;
      i < Math.min(this.itemCount, (this.page + 1) * SPATIAL_PAGE_SIZE);
      i++
    ) {
      const item = this.#columnItem(i);
      if (item) result.push(item);
    }
    return result;
  }

  retryEngine(): void {
    this.#engineSync.closeEngine();
    this.#engineSync.selection.prefer(this.preference);
    this.#engineSync.fallback = undefined;
    this.#contextFailed = false;
    this.options.repaint();
  }

  protected admitNodeRenderer(
    ...args: Parameters<typeof admitGraphNodeRenderer>
  ): ReturnType<typeof admitGraphNodeRenderer> {
    return import('./graph-node-renderer.js').then(({ admitGraphNodeRenderer }) =>
      admitGraphNodeRenderer(...args),
    );
  }

  #panCamera(dx: number, dy: number): LyraGraphCamera {
    return panGraphCamera(this.currentCamera, dx, dy, this.viewport(), this.preference === 'webgl' ? graphWebglCamera : undefined);
  }

  prepare(): void {
    const preference = this.options.sourceMode?.() ? 'builtin' : this.host.engine ?? 'builtin';
    if (this.preference !== preference) {
      this.#engineSync.closeEngine();
      this.preference = preference;
      this.#engineSync.selection.prefer(preference);
      this.#engineSync.fallback = undefined;
      this.#contextFailed = false;
    }
    const columns = this.options.columns?.();
    if (columns) {
      if (this.columns !== columns || this.hiddenTypes !== this.host.hiddenTypes) {
        this.columns = columns;
        this.hiddenTypes = this.host.hiddenTypes;
        this.#columnScene = graphEngineColumnScene(columns, this.hiddenTypes);
        this.world = [];
        this.edges = [];
        this.items = [];
        this.#communityCounts.clear();
        if (!this.#canDraw) this.#lastKeyActivation = undefined;
        this.#worldById.clear();
        this.#nodeIndexById.clear();
        this.source = undefined;
        this.paint = undefined;
        this.#engineSync.engineDataKey = undefined;
        this.page = Math.min(this.page, Math.max(0, Math.ceil(this.itemCount / SPATIAL_PAGE_SIZE) - 1));
        this.#setHover(undefined);
      }
      if (this.#engineSync.selection.renderer === 'builtin' && this.host.view === '3d') {
        this.#engineSync.failEngine('unsupported');
      }
      this.#admitCamera();
      return;
    }
    if (this.columns) {
      this.columns = undefined;
      this.#columnScene = undefined;
      this.source = undefined;
      this.#engineSync.engineDataKey = undefined;
    }
    const model = this.options.model();
    if (this.source !== model || this.hiddenTypes !== this.host.hiddenTypes) {
      this.source = model;
      this.hiddenTypes = this.host.hiddenTypes;
      const projected = buildSpatialWorldScene(model, this.host.hiddenTypes, (node) =>
        this.options.nodeShape(node),
      );
      this.world = projected.world;
      this.#worldById = projected.worldById;
      this.#nodeIndexById = projected.nodeIndexById;
      this.edges = projected.edges;
      this.#communityCounts = projected.communityCounts;
      this.items = projected.items;
      if (!this.#canDraw) this.#lastKeyActivation = undefined;
      this.paint = undefined;
      this.page = Math.min(this.page, Math.max(0, Math.ceil(this.itemCount / SPATIAL_PAGE_SIZE) - 1));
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

  #normalizeCamera(value: unknown): LyraGraphCamera {
    return this.preference === 'webgl'
      ? graphWebglCamera(value, this.currentCamera)
      : normalizeGraphCamera(value, this.currentCamera);
  }

  #admitCamera(): void {
    if (this.#authoredCamera !== this.host.camera) {
      this.#authoredCamera = this.host.camera;
      // The caller's camera replaces a gesture whose event is still pending, and is itself silent.
      this.#notifyCamera = false;
      this.#pendingInitialFit = false;
      this.#engineSync.pendingEngineFit = undefined;
      this.currentCamera = this.#authoredCamera
        ? this.#normalizeCamera(this.#authoredCamera)
        : fittedGraphCamera(this.world, this.viewport(), undefined, this.edges);
      if (!this.#authoredCamera && this.#engineSync.enginePendingScene()) {
        // The companion does not hold this scene yet: fit it right after the scene is pushed.
        this.#pendingInitialFit = true;
        this.builtin?.invalidate();
        return;
      }
      const engine = this.#engineSync.activeEngine;
      if (
        engine &&
        !this.#engineSync.engineOperation(engine, (current) => {
          if (!this.#authoredCamera && engine.fit) {
            const camera = this.#normalizeCamera(engine.fit());
            if (!current()) return;
            this.currentCamera = camera;
          }
          engine.setCamera(this.currentCamera);
        })
      ) {
        return;
      }
      this.builtin?.invalidate();
    }
  }

  update(repaint = true): void {
    if (!this.host.isConnected || this.host.view === '2d') {
      this.disconnect();
      return;
    }
    if (repaint) {
      this.paint = undefined;
      this.#engineSync.clearRgbaCache();
    }
    const next = this.host.renderRoot.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]') ?? undefined;
    const engineSurface = this.host.renderRoot.querySelector<HTMLElement>('[data-webgl-host]') ?? undefined;
    if (this.#engineSync.engineSurface !== engineSurface) {
      this.#engineSync.closeEngine();
      this.#engineSync.engineSurface = engineSurface;
    }
    if (this.canvas !== next) {
      this.#cancelGesture();
      this.builtin?.dispose();
      this.builtin = undefined;
      this.#drawn = undefined;
      this.canvas = next;
      this.#fitInitialCanvas();
      try {
        this.context = next?.getContext('2d') ?? undefined;
      } catch {
        this.context = undefined;
      }
      if (next && this.context) {
        if (this.#builtinCtor) this.builtin = new this.#builtinCtor(next, this.context);
        else this.#ensureBuiltinEngine();
      }
      if (next && !this.context && !this.#contextFailed) {
        this.#contextFailed = true;
        this.options.afterUpdate(() => {
          if (!this.#contextFailed || this.host.view !== '3d') return;
          this.#engineSync.failEngine('unsupported');
          this.options.unavailable();
          this.options.repaint();
        }, 'graph-spatial-context');
      }
    }
    const surface = this.#engineSync.selection.renderer === 'webgl' ? engineSurface : next;
    if (this.#observedSurface !== surface) {
      this.resize?.disconnect();
      this.intersection?.disconnect();
      this.#stopDpr?.();
      this.#stopDpr = undefined;
      this.#observedSurface = surface;
      this.visible = this.#engineSync.selection.renderer !== 'webgl';
      const document = this.host.ownerDocument;
      const view = document.defaultView;
      if (surface && view) {
        const current = (): boolean =>
          this.host.isConnected && this.host.ownerDocument === document && this.#observedSurface === surface;
        // Zoom and display moves can change DPR without resizing. Refresh both canvases and the
        // companion style.
        this.#stopDpr = watchDevicePixelRatio(view, () => {
          if (current()) this.invalidate();
        });
        const Resize = view.ResizeObserver;
        if (Resize) {
          const observer = new Resize(() => {
            if (this.resize !== observer || !current()) return;
            this.#fitInitialCanvas();
            this.builtin?.invalidate();
            this.#engineSync.syncVisibility();
            this.schedule();
          });
          this.resize = observer;
          observer.observe(surface);
        }
        const Intersection = view.IntersectionObserver;
        if (Intersection) {
          this.#visibilityReported = false;
          const observer = new Intersection((entries) => {
            if (this.intersection !== observer || !current()) return;
            // An IntersectionObserver callback always receives at least one entry.
            this.visible = entries.at(-1)!.isIntersecting;
            this.#visibilityReported = true;
            this.syncVisibility();
          });
          this.intersection = observer;
          observer.observe(surface);
        } else {
          this.visible = surface.clientWidth > 0 && surface.clientHeight > 0;
        }
      }
    }
    this.#syncNoteRegions();
    this.#engineSync.ensureEngine();
    if (this.canvas && this.context && !this.builtin && this.#engineSync.selection.renderer !== 'webgl') {
      if (this.#builtinCtor) this.builtin = new this.#builtinCtor(this.canvas, this.context);
      else this.#ensureBuiltinEngine();
    }
    this.schedule();
    const row = this.#focusedRow;
    this.#focusedRow = undefined;
    if (row) {
      // Moving a row drops its focus. A row whose record left the page passes it to the first one.
      if (!row.isConnected) this.#focusAfterViewChange = true;
      else if (!activeElementIn(this.host.shadowRoot)) row.focus({ preventScroll: true });
    }
    if (this.#focusAfterViewChange) {
      this.#focusAfterViewChange = false;
      (
        this.host.renderRoot.querySelector<HTMLElement>('[part="spatial-list-item"]') ??
        surface ??
        this.host.renderRoot.querySelector<HTMLElement>('[data-spatial-action="3d"]')
      )?.focus();
    }
  }

  #syncNoteRegions(): void {
    const live = new Set(this.host.renderRoot.querySelectorAll<HTMLElement>('.spatial-scene > .spatial-notes'));
    for (const [notes, region] of this.#noteRegions) {
      if (!live.has(notes)) {
        region();
        this.#noteRegions.delete(notes);
      }
    }
    for (const notes of live) {
      const region = this.#noteRegions.get(notes);
      if (region) {
        region.refresh();
        continue;
      }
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
    this.#engineSync.engineSurface?.removeEventListener('wheel', this.wheel);
    this.#engineSync.disconnect();
    this.#stopDpr?.();
    this.#stopDpr = undefined;
    this.#noticeMounted = false;
    this.#customNoticeShown = false;
    this.#glowNoticeShown = false;
    this.preference = undefined;
    this.#observedSurface = undefined;
    this.#cancelHover();
    this.#builtinEpoch++;
    this.#builtinLoad = undefined;
    this.builtin?.dispose();
    this.builtin = undefined;
    this.#drawn = undefined;
    this.#cancelGesture();
    this.frame.cancel();
    this.#notifyCamera = false;
    this.#focusedRow = undefined;
    this.#lastKeyActivation = undefined;
    this.resize?.disconnect();
    this.resize = undefined;
    this.intersection?.disconnect();
    this.intersection = undefined;
    this.canvas = undefined;
    this.context = undefined;
    this.hover = undefined;
    this.paint = undefined;
    this.visible = true;
    this.#visibilityReported = true;
    this.#contextFailed = false;
  }

  invalidate(): void {
    this.paint = undefined;
    this.builtin?.invalidate();
    this.schedule();
  }

  #fitInitialCanvas(): void {
    if (!this.#pendingInitialFit || !this.canvas?.clientWidth || !this.canvas.clientHeight) return;
    this.#pendingInitialFit = false;
    this.currentCamera = fittedGraphCamera(this.world, this.viewport(), undefined, this.edges);
    this.fittedDistance = this.currentCamera.distance;
    this.builtin?.invalidate();
  }

  private viewport(): SpatialViewport {
    const surface = this.#engineSync.selection.renderer === 'webgl' ? this.#engineSync.engineSurface : this.canvas;
    return {
      width: Math.max(1, surface?.clientWidth || this.options.viewport().width),
      height: Math.max(1, surface?.clientHeight || this.options.viewport().height),
    };
  }

  position(id: string): LyraGraphPosition | undefined {
    this.prepare();
    const row = this.#columnScene?.nodeIndex(id) ?? this.#nodeIndexById.get(id);
    if (row !== undefined) {
      const result = this.#engineSync.positionOf(row);
      if (result.hit) return result.value;
    }
    if (this.#columnScene) {
      const data = this.#columnScene.data;
      if (row === undefined) return undefined;
      return data.positions
        ? Object.freeze({
            x: data.positions[row * 3]!,
            y: data.positions[row * 3 + 1]!,
            z: data.positions[row * 3 + 2]!,
          })
        : spatialNodePosition({ id });
    }
    return this.#worldById.get(id)?.position;
  }

  screenPosition(id: string): { x: number; y: number } | undefined {
    if (this.host.view !== '3d' || this.#engineSync.selection.renderer === 'list') return undefined;
    if (this.#engineSync.selection.renderer === 'webgl') {
      return this.#engineSync.screenPositionOf(id);
    }
    if (!this.canvas) return undefined;
    const node = this.#worldById.get(id);
    const point = node && projectSpatialPoint(node.position, this.currentCamera, this.viewport());
    if (!point) return undefined;
    const bounds = this.canvas.getBoundingClientRect();
    const hostBounds = this.host.getBoundingClientRect();
    if (!(bounds.width > 0) || !(bounds.height > 0)) return undefined;
    const scale = layoutScale(this.canvas);
    return {
      x: bounds.left - hostBounds.left + point.x * scale.x,
      y: bounds.top - hostBounds.top + point.y * scale.y,
    };
  }

  fit(padding?: number): void {
    this.prepare();
    const engine = this.#engineSync.engine;
    // Fit after pushing the current scene to avoid framing stale data. While loading, use the
    // builtin fit for the mount camera and refit in the companion.
    const queued = this.#engineSync.enginePendingScene() ? { padding } : undefined;
    if (queued && engine) {
      this.#engineSync.pendingEngineFit = queued;
      this.schedule();
      return;
    }
    if (this.#engineSync.selection.renderer === 'webgl' && engine) {
      let camera: LyraGraphCamera | undefined;
      if (
        !this.#engineSync.engineOperation(engine, () => {
          if (engine.fit) camera = this.#normalizeCamera(engine.fit(padding));
        })
      ) {
        return;
      }
      if (camera) {
        this.fittedDistance = camera.distance;
        this.#changeCamera(camera);
        return;
      }
    }
    if (!this.world.length) {
      // Typed columns have no builtin scene to fit meanwhile, only the one the companion will hold.
      if (this.#columnScene?.data.nodeCount) this.#engineSync.pendingEngineFit = queued;
      return;
    }
    const camera = fittedGraphCamera(this.world, this.viewport(), padding, this.edges);
    this.fittedDistance = camera.distance;
    this.#changeCamera(camera);
    this.#engineSync.pendingEngineFit = queued;
  }

  focusNode(id: string, zoom?: number): boolean {
    this.prepare();
    const position = this.position(id);
    if (!position) return false;
    if (this.host.view === 'list' || this.#contextFailed || this.#engineSync.selection.renderer === 'list') {
      this.page = Math.floor(
        (this.#columnScene?.nodeIndex(id) ?? this.#nodeIndexById.get(id) ?? 0) / SPATIAL_PAGE_SIZE,
      );
      this.options.repaint();
    }
    this.#changeCamera({
      ...this.currentCamera,
      target: position,
      distance: zoom === undefined ? this.currentCamera.distance : this.fittedDistance / this.#safeZoom(zoom),
    });
    return true;
  }

  #safeZoom(value: number): number {
    const min = finiteRange(this.host.minZoom, 0.1, 0.001, 1000);
    const max = finiteRange(this.host.maxZoom, 8, 0.001, 1000);
    return finiteRange(value, 1, Math.min(min, max), Math.max(min, max));
  }

  private zoom(factor: number, point?: { readonly x: number; readonly y: number }): void {
    const zoom = this.#safeZoom((this.fittedDistance / this.currentCamera.distance) * factor);
    const distance = this.fittedDistance / zoom;
    const normalize = this.preference === 'webgl' ? graphWebglCamera : normalizeGraphCamera;
    this.#changeCamera(
      point
        ? zoomGraphCameraAt(this.currentCamera, distance, point, this.viewport(), normalize)
        : { ...this.currentCamera, distance },
    );
  }

  private orbit(yaw: number, pitch: number): void {
    this.#changeCamera({
      ...this.currentCamera,
      yaw: this.currentCamera.yaw + yaw,
      pitch: this.currentCamera.pitch + pitch,
    });
  }

  #changeCamera(camera: LyraGraphCamera): void {
    this.#pendingInitialFit = false;
    this.#engineSync.pendingEngineFit = undefined; // the latest camera intent wins over a queued fit
    this.currentCamera = this.#normalizeCamera(camera);
    const engine = this.#engineSync.activeEngine;
    if (engine && !this.#engineSync.engineOperation(engine, () => engine.setCamera(this.currentCamera))) return;
    this.builtin?.invalidate();
    this.#notifyCamera = true;
    this.schedule();
  }

  get #canDraw(): boolean {
    return this.visible && !this.host.ownerDocument.hidden;
  }

  /** An intersecting surface may belong to a background tab with no animation frames. */
  syncVisibility(): void {
    if (!this.#canDraw) {
      if (this.host.ownerDocument.hidden || !this.#notifyCamera) this.frame.cancel();
      this.#cancelHover();
      this.#dropReplaced();
    }
    this.#engineSync.syncVisibility();
    if (this.#canDraw) {
      this.#engineSync.ensureEngine();
      this.schedule();
    }
  }

  /** Replaced data is not kept for a picture nobody sees. */
  #dropReplaced(): void {
    if (this.#drawn?.paint && this.#drawn.world !== this.world) {
      this.builtin?.clearScene();
      this.#drawn = { world: [], edges: [] };
    }
    this.#engineSync.dropReplaced();
  }

  private schedule(): void {
    if (!this.#canDraw) this.#dropReplaced();
    if (!this.host.isConnected || this.host.view === '2d' || this.frame.pending ||
      this.host.ownerDocument.hidden || (!this.visible && !this.#notifyCamera)) {
      return;
    }
    this.frame.schedule(() => {
      if (!this.host.isConnected || this.host.view === '2d') return;
      if (this.#canDraw) this.draw();
      else this.#dropReplaced();
      if (this.#notifyCamera) {
        this.#notifyCamera = false;
        this.options.cameraChanged(this.#normalizeCamera(this.currentCamera));
      }
    });
  }

  private builtinFrame(): GraphBuiltin3dFrame {
    return {
      world: this.world,
      edges: this.edges,
      camera: this.currentCamera,
      viewport: this.viewport(),
      paint: (this.paint ??= this.options.paint(this.world, this.edges)),
      fittedDistance: this.fittedDistance,
      selectedNodeIds: this.host.selectedNodeIds,
      selectedEdgeIds: this.host.selectedEdgeIds,
      dimmedNodeIds: this.host.dimmedNodeIds,
      dimmedEdgeIds: this.host.dimmedEdgeIds,
      focusNodeId: this.host.focusNodeId,
      hover: this.hover,
      nodeLabels: this.host.nodeLabels,
      withEdgeLabels: this.host.withEdgeLabels,
      edgeLabelMinZoom: this.host.edgeLabelMinZoom,
    };
  }

  private draw(): void {
    if (this.host.view !== '3d') return;
    if (this.#engineSync.selection.renderer === 'webgl') {
      this.#engineSync.drawEngine();
      return;
    }
    if (!this.builtin) return;
    const frame = this.builtinFrame();
    this.builtin.draw(frame);
    this.#drawn = { world: frame.world, edges: frame.edges, paint: frame.paint };
  }

  /** The present item for one the canvas shows, if the newest data still has it. */
  #present(hit: SpatialHit | undefined): SpatialHit | undefined {
    const scene = this.#columnScene;
    if (hit?.kind === 'node') {
      if (!scene) return this.#worldById.has(hit.id) ? { ...hit, node: this.#worldById.get(hit.id)!.node } : undefined;
      const index = scene.nodeIndex(hit.id);
      return index === undefined ? undefined : this.#rows().item(index);
    }
    if (!hit) return undefined;
    const same = (edge: LyraGraphEdge) => graphLinkIdentity(edge) === hit.id && edge.source === hit.edge.source && edge.target === hit.edge.target;
    if (!scene) {
      const edge = this.edges.find(same);
      return edge && { ...hit, edge };
    }
    const row = scene.edgeRows.indexOf(Number(hit.id.slice(COLUMN_EDGE.length)));
    const found = row < 0 ? undefined : this.#rows().item(scene.nodeRows.length + row);
    return found?.kind === 'link' && same(found.edge) ? found : undefined;
  }

  private hit(clientX: number, clientY: number): SpatialHit | undefined {
    if (this.#engineSync.selection.renderer === 'webgl' && this.#engineSync.engineSurface) {
      const point = spatialSurfacePoint(this.#engineSync.engineSurface, clientX, clientY);
      return point ? this.#engineSync.engineHit(this.#engineSync.engine?.pick?.(point.x, point.y) ?? null, true) : undefined;
    }
    return this.#present(this.builtin?.hit(clientX, clientY, { ...this.builtinFrame(), ...this.#drawn }));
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
      if (point && this.host.isConnected && this.host.view === '3d' && !this.gesture) {
        this.#setHover(this.hit(point.x, point.y));
      }
    });
  }

  #setHover(next: SpatialHit | undefined): void {
    if (this.hover?.kind === next?.kind && this.hover?.id === next?.id) return;
    const previous = this.hover;
    this.hover = next;
    const surface = this.#engineSync.selection.renderer === 'webgl' ? this.#engineSync.engineSurface : this.canvas;
    if (surface) {
      surface.title =
        next?.kind === 'node'
          ? this.options.nodeTooltip(next.node)
          : next?.kind === 'link'
            ? this.options.edgeTooltip(next.edge)
            : '';
    }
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

  readonly #enginePointerDown = {
    capture: true,
    handleEvent: () => {
      this.#engineSync.engineSurface?.focus();
    },
  };
  readonly #enginePointerMove = {
    capture: true,
    handleEvent: () => {
      if (!this.#engineSync.usingDefaultGl2) this.schedule();
    },
  };
  readonly #pointerDown = (event: PointerEvent): void => {
    if (this.#engineSync.selection.renderer === 'webgl') return;
    if (event.button !== 0 || this.gesture) return;
    this.#cancelHover();
    this.canvas?.focus();
    this.gesture = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      pan: event.shiftKey,
    };
    if (this.canvas) capturePointer(this.canvas, event.pointerId);
    this.#setHover(undefined);
  };
  readonly #pointerMove = (event: PointerEvent): void => {
    if (this.#engineSync.selection.renderer === 'webgl') {
      this.schedule();
      return;
    }
    const gesture = this.gesture;
    if (!gesture) {
      this.#queueHover(event.clientX, event.clientY);
      return;
    }
    if (gesture.id !== event.pointerId) return;
    gesture.moved ||= Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 5;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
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
  readonly #pointerCancel = (event: PointerEvent): void => {
    this.#cancelHover();
    if (event.pointerId === this.gesture?.id) this.#cancelGesture();
  };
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
    if (
      this.#engineSync.selection.renderer === 'webgl'
        ? focused !== this.#engineSync.engineSurface
        : focused !== this.canvas && !this.gesture
    ) {
      return;
    }
    // Only ever bound as a listener on the canvas or engine surface, so currentTarget is that element.
    const surface = event.currentTarget as Element;
    const delta = wheelZoomDelta(event, surface.clientHeight);
    // A horizontal swipe carries no zoom and stays with the page.
    if (delta === 0) return;
    event.preventDefault();
    this.zoom(wheelZoomFactor(delta), spatialSurfacePoint(surface, event.clientX, event.clientY));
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
      else this.orbit(dx * SPATIAL_ORBIT_STEP, -dy * SPATIAL_ORBIT_STEP);
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      this.zoom(event.key === '-' ? 1 / 1.2 : 1.2);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.fit();
    } else if (event.key === 'Escape') {
      this.options.clearSelection();
    }
  };

  #changeView(view: '3d' | 'list'): void {
    this.#cancelGesture();
    if (view === '3d') {
      this.#contextFailed = false;
      this.#engineSync.selection.prefer(this.preference);
      this.#engineSync.fallback = undefined;
    }
    this.host.view = view;
    this.options.repaint();
    this.#focusAfterViewChange = true;
    this.options.viewChanged();
  }

  #changePage(delta: number): void {
    this.page = Math.max(0, Math.min(Math.ceil(this.itemCount / SPATIAL_PAGE_SIZE) - 1, this.page + delta));
    this.#focusAfterViewChange = true;
    this.options.repaint();
  }

  #listKeyDown(item: SpatialListItem, event: KeyboardEvent): void {
    if (item.kind !== 'node' || (event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
    // Match 2D activation. Ignore claimed, composing or Alt presses and allow Ctrl/Meta only for
    // multiselect.
    if (isHandledOrComposingKey(event) || event.altKey) return;
    if (this.host.selectionMode !== 'multiple' && (event.ctrlKey || event.metaKey)) return;
    const time = this.host.ownerDocument.defaultView?.performance.now() ?? 0;
    if (this.#lastKeyActivation?.id === item.node.id && time - this.#lastKeyActivation.time <= 500) {
      this.#lastKeyActivation = undefined;
      this.options.expand(item.node.id);
    } else {
      this.#lastKeyActivation = { id: item.node.id, time };
    }
  }

  #activateItem(item: SpatialListItem, event: MouseEvent | KeyboardEvent): void {
    if (item.kind === 'node') this.options.activate({ kind: 'node', id: item.node.id, node: item.node }, event);
    else if (item.kind === 'link') {
      this.options.activate({ kind: 'link', id: graphLinkIdentity(item.edge), edge: item.edge }, event);
    } else {
      this.options.community(item.community);
    }
  }

  render(limitNotices: TemplateResult): TemplateResult {
    this.prepare();
    const focused = activeElementIn(this.host.shadowRoot);
    this.#focusedRow = focused?.getAttribute('part') === 'spatial-list-item' ? (focused as HTMLElement) : undefined;
    const renderer = this.#engineSync.selection.renderer;
    const customUnavailable =
      this.host.nodeRenderer != null &&
      !this.#engineSync.meshFailed &&
      (this.#engineSync.meshUnavailable || this.host.view !== '3d' || renderer !== 'webgl');
    const glowUnavailable =
      this.host.glow === true &&
      (this.#engineSync.glowUnavailable || this.host.view !== '3d' || renderer !== 'webgl');
    // Each notice announces its own transition to shown; one never masks or re-triggers the other.
    if (customUnavailable !== this.#customNoticeShown) {
      this.#customNoticeShown = customUnavailable;
      if (this.#noticeMounted && customUnavailable) {
        this.options.afterUpdate(() => {
          if (this.host.isConnected && this.#customNoticeShown) {
            this.options.effectNotice?.('graphCustomNodesUnavailable');
          }
        }, 'graph-effect-notice-custom');
      }
    }
    if (glowUnavailable !== this.#glowNoticeShown) {
      this.#glowNoticeShown = glowUnavailable;
      if (this.#noticeMounted && glowUnavailable) {
        this.options.afterUpdate(() => {
          if (this.host.isConnected && this.#glowNoticeShown) {
            this.options.effectNotice?.('graphGlowUnavailable');
          }
        }, 'graph-effect-notice-glow');
      }
    }
    this.#noticeMounted = true;
    const list = this.host.view === 'list' || this.#contextFailed || renderer === 'list';
    return renderGraphSpatial({
      view: this.host.view,
      preference: this.preference,
      renderer,
      selectionMode: this.host.selectionMode,
      selectedNodeIds: this.host.selectedNodeIds,
      selectedEdgeIds: this.host.selectedEdgeIds,
      hasHostAriaLabel: this.host.hasAttribute('aria-label'),
      label: this.host.label,
      accessibleLabel: this.host.accessibleLabel,
      list,
      itemCount: this.itemCount,
      sceneNodeCount: this.#columnScene?.data.nodeCount ?? this.world.length,
      page: this.page,
      pageItems: this.#pageItems(),
      communityCounts: this.#communityCounts,
      instructionsId: this.#instructionsId,
      meshFailed: this.#engineSync.meshFailed,
      customUnavailable,
      glowUnavailable,
      contextFailed: this.#contextFailed,
      fallback: this.#engineSync.fallback,
      enginePending: this.#engineSync.enginePending,
      limitNotices,
      options: this.options,
      onChangeView: (view) => this.#changeView(view),
      onFit: () => this.fit(),
      onOrbit: (yaw, pitch) => this.orbit(yaw, pitch),
      onZoom: (factor) => this.zoom(factor),
      onKeyDown: this.#keyDown,
      onArmWheel: this.#armWheel,
      onDisarmWheel: this.#disarmWheel,
      enginePointerMove: this.#enginePointerMove,
      enginePointerDown: this.#enginePointerDown,
      onPointerDown: this.#pointerDown,
      onPointerMove: this.#pointerMove,
      onPointerUp: this.#pointerUp,
      onPointerCancel: this.#pointerCancel,
      onCanvasPointerLeave: () => {
        if (!this.gesture) {
          this.#cancelHover();
          this.#setHover(undefined);
        }
      },
      onCanvasDblClick: (event) => {
        const hit = this.hit(event.clientX, event.clientY);
        if (hit?.kind === 'node') this.options.expand(hit.id);
      },
      onListKeyDown: (item, event) => this.#listKeyDown(item, event),
      onActivateItem: (item, event) => this.#activateItem(item, event),
      onChangePage: (delta) => this.#changePage(delta),
    });
  }
}
