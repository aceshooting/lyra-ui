import type { PropertyValues } from 'lit';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ensureLazyChildren } from '../../../internal/lazy-children.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import type { LyraGraphColumns } from '../../../internal/typed-columns.js';
import type { Graph2dReconciler } from './graph-2d-reconciler.js';
import type { GraphActions } from './graph-actions.js';
import type { GraphCanvasSurface } from './graph-canvas-surface.js';
import { graphChunks } from './graph-chunks.js';
import { hasD3ForceModules, type GraphHost, type GraphMessages } from './graph-host.js';
import type { D3Modules, D3PresetModules } from './graph-loader.js';
import type { LyraGraphNodeRenderer } from './graph-node-renderer.js';
import { HULL_PADDING, type GraphScene, type SimLink, type SimNode } from './graph-scene.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphSpatialBridge } from './graph-spatial-bridge.js';
import type { GraphSvgSurface } from './graph-svg-surface.js';
import { graphLoadFailureMessageKey } from './graph-template.js';
import type { GraphViewport } from './graph-viewport.js';

// Source navigation registers the pager the first time it renders.
const GRAPH_CHILDREN = { pagination: () => import('../../lr-pagination.js') };

export interface GraphLifecycleHost extends GraphHost {
  readonly glow: boolean;
  readonly nodeRenderer: LyraGraphNodeRenderer | null | undefined;
  readonly graphColumns?: LyraGraphColumns;
}

export interface GraphLifecycleHooks {
  readonly loadLibrary: () => Promise<D3Modules | null>;
  readonly loadPresetLibrary: () => Promise<D3PresetModules | null>;
  readonly isDefaultLoadLibrary: () => boolean;
  readonly superUpdateComplete: () => Promise<boolean>;
  readonly updateBrowserDerivedState: (fn: () => void) => void;
  readonly scheduleAfterUpdate: (callback: () => void, key?: string) => void;
  readonly connect2d: () => void;
  readonly paintGraph: () => void;
  readonly focusNode: (id: string, options?: { zoom?: number | undefined }) => Promise<boolean>;
  readonly graphColumnsBlocked: () => boolean;
  readonly syncGraphHostRole: () => void;
  readonly loading: () => boolean;
  readonly setLoading: (value: boolean) => void;
  readonly loadFailed: () => boolean;
  readonly setLoadFailed: (value: boolean) => void;
  readonly containerSize: () => { width: number; height: number } | null;
  readonly setContainerSize: (size: { width: number; height: number } | null) => void;
  readonly simNodes: () => SimNode[];
  readonly setSimNodes: (nodes: SimNode[]) => void;
  readonly setSimLinks: (links: SimLink[]) => void;
  readonly setActiveGraphItem: (index: number) => void;
  readonly graphLiveText: () => string;
  readonly setGraphLiveText: (text: string) => void;
  readonly canvasEl: () => HTMLCanvasElement | undefined;
  readonly clearSvgTemplate: () => void;
  readonly consumeExplicitRefresh: () => boolean;
}

/**
 * Owns 2D/3D runtime loading, intersection visibility, delayed detach cleanup,
 * style-cache invalidation, and `willUpdate`/`updated`/camera lifecycle orchestration
 * for `<lr-graph>`.
 */
export class GraphLifecycleController {
  reconciler?: Graph2dReconciler;
  reconcilerLoad?: Promise<void>;
  libraryLoad?: Promise<void>;
  d3LoadFailed = false;
  /** Code of the 2D view that could not be fetched: its runtime, or the surface of a renderer. */
  readonly #failedChunks = new Set<'runtime' | 'svg' | 'canvas'>();
  reuseDrawing = false;
  paintUpdate = true;
  #detachReleaseTimer?: ReturnType<typeof globalThis.setTimeout>;
  #detachedReleased = false;
  #loadGeneration = 0;
  #graphAnnouncementsReady = false;
  #isMounting = true;
  #detachedGraphChanges = new Map<PropertyKey, unknown>();
  lastAppliedFocusNodeId: string | null = null;
  #intersectionObserver?: IntersectionObserver;
  #visibilityDocument?: Document;
  #reducedMotion = false;
  #graphColumnsAnnounced?: LyraGraphColumns;

  constructor(
    private readonly host: GraphLifecycleHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly catalog: GraphSourceNavigator,
    private readonly canvasSurface: GraphCanvasSurface,
    private readonly svgSurface: GraphSvgSurface,
    private readonly bridge: GraphSpatialBridge,
    private readonly announcements: AnnouncementSinkController,
    private readonly messages: GraphMessages,
    private readonly hooks: GraphLifecycleHooks,
  ) {}

  get loadFailureMessageKey(): 'graphMissingLibrary' | 'graphSourceSceneError' {
    return graphLoadFailureMessageKey(this.d3LoadFailed);
  }

  /** Every other `renderer` value draws with SVG. */
  get #surfaceChunk(): 'svg' | 'canvas' {
    return this.host.renderer === 'canvas' ? 'canvas' : 'svg';
  }

  /** Hydration first renders the loading state of the server, whatever failed meanwhile. */
  get #chunkFailed(): boolean {
    return this.host.hasUpdated && (this.#failedChunks.has('runtime') || this.#failedChunks.has(this.#surfaceChunk));
  }

  get load2dFailed(): boolean {
    return this.d3LoadFailed || this.#chunkFailed;
  }

  /**
   * Keep the server loading branch until Lit claims the hydration markers. A cached import could
   * otherwise replace the shadow tree. Client-only mounts need just the first update.
   */
  async #firstUpdateSettled(): Promise<boolean> {
    try {
      await this.hooks.superUpdateComplete();
    } catch {
      return false;
    }
    await new Promise<void>((resolve) => this.hooks.updateBrowserDerivedState(resolve));
    return true;
  }

  async #failChunk(chunk: 'runtime' | 'svg' | 'canvas'): Promise<void> {
    this.#failedChunks.add(chunk);
    if (!(await this.#firstUpdateSettled())) return;
    if (!this.host.isConnected || this.host.view !== '2d' || !this.#chunkFailed) return;
    this.hooks.setLoading(false);
    this.hooks.setLoadFailed(true);
  }

  #ensureSurface(): void {
    const chunk = this.#surfaceChunk;
    const surface = chunk === 'canvas' ? this.canvasSurface : this.svgSurface;
    void surface.ensureLoaded().then(() => {
      if (this.#failedChunks.delete(chunk)) this.hooks.paintGraph();
    }, () => this.#failChunk(chunk));
  }

  onThemeChange(): void {
    const reduced = prefersReducedMotion(this.host);
    if (reduced !== this.#reducedMotion) {
      this.#reducedMotion = reduced;
      if (reduced) {
        this.scene.settleSimulation();
      } else if (this.viewport.visible && this.host.view === '2d' && this.scene.safeSeed == null) {
        if (this.hooks.simNodes().length >= 1500) this.scene.resumeLargeForceLoop();
        else this.scene.simulation?.restart();
      }
    }
    this.invalidateStyleCaches();
    this.viewport.refreshRelativeSize();
    if (this.host.view !== '2d') this.bridge.spatial?.invalidate();
    else if (this.host.renderer === 'canvas') this.canvasSurface.markCanvasDirty();
  }

  /**
   * Reparenting, adoption and themes can change inherited colors, visibility and text metrics
   * without a property update.
   */
  invalidateStyleCaches(): void {
    this.scene.linkPaintVisibilityCache.clear();
    this.scene.resolvedCssColorCache.clear();
    this.scene.edgeLabelWidthCache.clear();
    this.scene.navigableLinksCache = undefined;
    this.canvasSurface.canvasScene = undefined;
    this.canvasSurface.pickDirty = true;
  }

  #ensure2dRuntime(): Promise<void> {
    if (this.reconciler) return Promise.resolve();
    if (this.reconcilerLoad) return this.reconcilerLoad;
    const pending = Promise.all([
      this.scene.ensure2dLoaded(),
      graphChunks.reconciler(),
    ])
      .then(([, { createGraph2dReconciler }]) => {
        if (!this.reconciler) {
          this.reconciler = createGraph2dReconciler(
            this.host,
            this.viewport,
            this.scene,
            this.actions,
            this.catalog,
            this.canvasSurface,
            this.svgSurface,
            this.messages,
            {
              setActiveGraphItem: (index) => this.hooks.setActiveGraphItem(index),
              setGraphLiveText: (text) => this.hooks.setGraphLiveText(text),
              lastAppliedFocusNodeId: () => this.lastAppliedFocusNodeId,
              setLastAppliedFocusNodeId: (id) => {
                this.lastAppliedFocusNodeId = id;
              },
              focusNode: (id) => {
                void this.hooks.focusNode(id);
              },
            },
          );
        }
      })
      .finally(() => {
        if (this.reconcilerLoad === pending) this.reconcilerLoad = undefined;
      });
    this.reconcilerLoad = pending;
    return pending;
  }

  #announceBlockedColumns(): void {
    const value = this.host.graphColumns;
    if (!this.hooks.graphColumnsBlocked()) {
      this.#graphColumnsAnnounced = undefined;
      return;
    }
    if (this.#graphColumnsAnnounced === value) return;
    this.#graphColumnsAnnounced = value;
    this.hooks.scheduleAfterUpdate(() => {
      if (this.host.isConnected && this.host.graphColumns === value && this.hooks.graphColumnsBlocked()) {
        this.announcements.announceAssertive(
          this.messages.localize('largeDataInvalid', undefined, { column: 'graphColumns' }),
        );
      }
    }, 'graph-columns-error');
  }

  #setGraphVisibility(visible: boolean): void {
    const wasVisible = this.viewport.visible;
    this.viewport.visible = visible;
    if (!visible) {
      this.scene.stopLargeForceLoop();
      this.scene.simulation?.stop();
      if (this.canvasSurface.canvasDrawFrame.pending) this.canvasSurface.scheduleCanvasDraw();
    } else if (!wasVisible) {
      if (
        !this.#reducedMotion &&
        this.scene.safeSeed == null &&
        this.host.view === '2d' &&
        this.scene.simulation &&
        this.scene.simulation.alpha() > this.scene.simulation.alphaMin()
      ) {
        if (this.hooks.simNodes().length >= 1500) this.scene.resumeLargeForceLoop();
        else this.scene.simulation.restart();
      }
      if (this.canvasSurface.canvasDrawPending) {
        this.canvasSurface.canvasDrawPending = false;
        this.canvasSurface.scheduleCanvasDraw();
      }
    }
  }

  readonly #onVisibilityChange = (): void => {
    if (this.host.view === '3d') this.bridge.spatial?.syncVisibility();
    else if (this.canvasSurface.canvasDrawFrame.pending || this.canvasSurface.canvasDrawPending) {
      this.canvasSurface.scheduleCanvasDraw();
    }
  };

  #watchVisibility(connected = this.host.isConnected): void {
    const canvas = this.host.view === '3d' || (this.host.view === '2d' && this.host.renderer === 'canvas');
    const doc = connected && canvas ? this.host.ownerDocument : undefined;
    if (this.#visibilityDocument === doc) return;
    this.#visibilityDocument?.removeEventListener('visibilitychange', this.#onVisibilityChange);
    this.#visibilityDocument = doc;
    doc?.addEventListener('visibilitychange', this.#onVisibilityChange);
  }

  onConnected(): void {
    this.#watchVisibility();
    if (this.#detachReleaseTimer !== undefined) {
      globalThis.clearTimeout(this.#detachReleaseTimer);
      this.#detachReleaseTimer = undefined;
    }
    if (this.#detachedReleased) {
      this.#detachedReleased = false;
      if (this.host.view === '2d' && this.viewport.d3) {
        this.scene.rebuildSimulation();
        this.host.requestUpdate();
      }
    }
    if (this.host.hasUpdated) {
      this.invalidateStyleCaches();
      this.viewport.refreshRelativeSize();
    }
    this.catalog.sourceInputs = undefined;
    this.catalog.syncGraphSource();
    // Detached property changes can replace the render node even if their values round-trip.
    // Rebind d3 on reconnect.
    if (this.#detachedGraphChanges.size) {
      for (const [key, previous] of this.#detachedGraphChanges) {
        this.host.requestUpdate(key, previous);
      }
      this.#detachedGraphChanges.clear();
      this.hooks.paintGraph();
    }
    this.#reducedMotion = prefersReducedMotion(this.host);
    // A reparent can change container size without a property update. Re-arm both renderers
    // independently of d3. measureHostBox sets requested height itself because first mount
    // precedes willUpdate.
    if (this.host.fitTo === 'container') {
      this.viewport.syncHostResizeObserver();
      this.viewport.measureHostBox();
    }
    if (this.host.view === '2d') {
      this.hooks.connect2d();
    } else {
      this.hooks.setLoading(false);
      void this.bridge.ensureSpatial();
      this.hooks.paintGraph();
    }
  }

  connect2d(): void {
    // Observe the host on entry to 2D, including reconnects, before loading d3.
    const Observer = this.viewport.ownerWindow?.IntersectionObserver;
    if (!this.#intersectionObserver && Observer) {
      this.#intersectionObserver = new Observer((entries) => {
        this.#setGraphVisibility(entries.at(-1)?.isIntersecting ?? true);
      });
      this.#intersectionObserver.observe(this.host);
    }
    // Restart an interrupted layered load before callers can read a settled updateComplete.
    if (this.host.hasUpdated && !this.hooks.loadFailed()) void this.bridge.ensureLayered();
    // Preload the active 2D surface in parallel with d3.
    this.#ensureSurface();
    // Synchronous reparenting preserves the DOM and stopped simulation. Resume in place to keep
    // settled positions and avoid restarting the full animation.
    const needsForce = this.host.layout === 'force';
    const d3Ready = this.viewport.d3 && (!needsForce || hasD3ForceModules(this.viewport.d3));
    if (d3Ready && this.reconciler) {
      if (this.#failedChunks.delete('runtime')) this.hooks.setLoadFailed(this.load2dFailed);
      if (this.viewport.visible && !this.#reducedMotion && this.scene.safeSeed == null) {
        if (this.hooks.simNodes().length >= 1500) this.scene.resumeLargeForceLoop();
        else this.scene.simulation?.restart();
      }
      // The canvas survives reparenting but its resize and DPR watchers do not. Re-arm them
      // without waiting for a property change.
      const canvasEl = this.hooks.canvasEl();
      if (this.host.renderer === 'canvas' && canvasEl && canvasEl === this.viewport.zoomedEl) {
        this.canvasSurface.ensureCanvasOwnerRealm();
        this.viewport.syncHostResizeObserver();
        this.canvasSurface.watchCanvasDpr();
        this.canvasSurface.markCanvasDirty();
      }
      return;
    }
    const generation = ++this.#loadGeneration;
    const usePresetOnly = this.host.layout === 'preset' && this.hooks.isDefaultLoadLibrary();
    const loaderPromise = usePresetOnly ? this.hooks.loadPresetLibrary() : this.hooks.loadLibrary();
    const runtimePromise = this.#ensure2dRuntime();
    const pending = Promise.all([loaderPromise, runtimePromise])
      .then(async ([mods]) => {
        if (!(await this.#firstUpdateSettled())) return;
        if (generation !== this.#loadGeneration || !this.host.isConnected) return;
        this.#failedChunks.delete('runtime');
        this.hooks.setLoading(false);
        // Only a missing d3 module warrants a visible error and light-DOM alert. A disconnect does
        // not.
        if (!mods) {
          this.d3LoadFailed = true;
          this.hooks.setLoadFailed(true);
          return;
        }
        this.d3LoadFailed = false;
        this.hooks.setLoadFailed(this.load2dFailed);
        this.viewport.d3 = mods;
        this.scene.rebuildSimulation();
      }, () => (generation === this.#loadGeneration ? this.#failChunk('runtime') : undefined))
      .finally(() => {
        if (this.libraryLoad === pending) this.libraryLoad = undefined;
      });
    this.libraryLoad = pending;
  }

  #releaseDetachedResources(): void {
    this.#detachedReleased = true;
    this.scene.releaseDetachedState();
    this.viewport.detachZoom();
    this.canvasSurface.releaseDetachedResources();
    this.svgSurface.releaseDetachedDom();
    this.actions.svgCursorItems = [];
    this.hooks.setSimNodes([]);
    this.hooks.setSimLinks([]);
    this.hooks.clearSvgTemplate();
  }

  onDisconnectedBeforeSuper(): void {
    this.#watchVisibility(false);
    this.viewport.finishDeferredCamera(false);
    this.catalog.disconnect();
  }

  onDisconnectedAfterSuper(): void {
    this.bridge.disconnect();
    this.#loadGeneration += 1;
    this.scene.stopLargeForceLoop();
    this.scene.simulation?.stop();
    this.scene.edgeLabelWidthCache.clear();
    this.scene.linkPaintVisibilityCache.clear();
    this.scene.resolvedCssColorCache.clear();
    this.scene.visibleCommunitiesCache = undefined;
    this.scene.navigableLinksCache = undefined;
    this.canvasSurface.cancelGestures();
    this.canvasSurface.releaseOffscreenResources();
    // Retiring the tween also settles pending focusNode() and fit() calls.
    this.viewport.cancelCameraTween();
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = undefined;
    this.viewport.stopObservingSize();
    this.canvasSurface.stopDprWatch();
    this.canvasSurface.cancelFrames();
    this.actions.retireSvgHover();
    this.canvasSurface.canvasTooltipEl?.setAttribute('hidden', '');
    this.reconciler?.clearPendingFocus();
    this.viewport.viewportChangeFrame.cancel();
    // Preserve simulation identity across synchronous reparents and single-microtask detached
    // updates, then release all retained simulation/d3-zoom/position references once confirmed
    // disconnected on the next task so detached graphs never leak memory.
    if (this.#detachReleaseTimer !== undefined) globalThis.clearTimeout(this.#detachReleaseTimer);
    this.#detachReleaseTimer = globalThis.setTimeout(() => {
      this.#detachReleaseTimer = undefined;
      if (!this.host.isConnected) this.#releaseDetachedResources();
    }, 0);
  }

  onAdopted(): void {
    this.#watchVisibility();
    this.viewport.cancelCameraTween();
    this.catalog.sourceRestoreFocus = null;
    this.announcements.adopted();
    this.catalog.adopted();
    this.invalidateStyleCaches();
    this.canvasSurface.ensureCanvasOwnerRealm();
  }

  async focusNode(id: string, options?: { zoom?: number | undefined }): Promise<boolean> {
    if (this.catalog.sourceMode) {
      if (typeof id !== 'string' || !id.length || id.length + 5 > 65_536) return false;
      if (this.catalog.sourceList) return this.catalog.revealSourceRecord(`node:${id}`, false);
      const current = this.catalog.navigateSource();
      if (!(await this.catalog.ensureSourceScene(`node:${id}`, current)) || !current()) return false;
      return this.focusSceneNode(id, options, current);
    }
    if (this.hooks.graphColumnsBlocked()) return false;
    if (this.host.view === '2d' && !this.scene.visibleNodes().some((node) => node.id === id)) return false;
    return this.focusSceneNode(id, options);
  }

  async focusSceneNode(
    id: string,
    options?: { zoom?: number },
    currentSource: () => boolean = () => true,
  ): Promise<boolean> {
    if (this.catalog.sourceMode && this.host.view === '2d' && this.libraryLoad) {
      await this.libraryLoad;
      if (!currentSource() || !this.host.isConnected || this.host.view !== '2d') return false;
      await this.host.updateComplete;
      if (!currentSource() || !this.host.isConnected || this.host.view !== '2d') return false;
    }
    if (this.host.view !== '2d') return this.bridge.focusNodeSpatial(id, options?.zoom, currentSource);
    if (!this.reconciler) {
      if (this.hooks.loadFailed() || !(await this.viewport.when2dReady())) return false;
      if (!currentSource() || !this.host.isConnected || this.host.view !== '2d') return false;
    }
    return this.viewport.focusNode2d({
      id,
      zoom: options?.zoom,
      loadFailed: this.hooks.loadFailed(),
      currentSource,
      findNode: () => this.hooks.simNodes().find((n) => n.id === id),
      isSameNode: (node) => this.scene.simNodeById.get(node.id) === node,
      onArrived: (node) => {
        this.hooks.setGraphLiveText(
          this.messages.localize('graphNodeFocused', undefined, {
            label: this.scene.nodeAccessibleText(node as SimNode),
          }),
        );
      },
    });
  }

  fit(options?: { padding?: number | undefined }): void {
    if (this.hooks.graphColumnsBlocked()) return;
    if (this.host.view !== '2d') {
      this.bridge.fitSpatial(options?.padding);
      return;
    }
    if (!this.reconciler) {
      if (!this.hooks.loadFailed()) {
        void this.viewport.when2dReady().then((ready) => {
          if (ready && this.host.isConnected) this.fit(options);
        });
      }
      return;
    }
    this.viewport.fit2d({
      padding: options?.padding,
      loadFailed: this.hooks.loadFailed(),
      scene: {
        simNodes: this.hooks.simNodes(),
        nodeRadius: (node) => this.scene.nodeRadius(node as SimNode),
        visibleCommunityHulls: () =>
          this.scene.visibleCommunities().map((entry) => this.scene.communityHull(entry.members)),
        hullPadding: HULL_PADDING,
      },
      retry: () => this.fit(options),
    });
  }

  willUpdate(changed: PropertyValues, sourceSceneChanged: boolean): void {
    if (changed.has('view') && this.host.isConnected) {
      if (this.host.view !== '2d') {
        this.#loadGeneration += 1;
        this.scene.simulation?.stop();
        this.viewport.cancelCameraTween();
        this.canvasSurface.cancelGestures();
        this.canvasSurface.cancelFrames();
        this.canvasSurface.retire();
        // SVG hover belongs to the 2D surface being left; returning starts from no hover.
        this.actions.retireSvgHover();
        this.viewport.viewportChangeFrame.cancel();
        this.#intersectionObserver?.disconnect();
        this.#intersectionObserver = undefined;
        this.viewport.zoomedEl = undefined;
        this.svgSurface.gEl = undefined;
        this.scene.boundNodeEls = new WeakSet();
        this.viewport.syncHostResizeObserver();
      } else if (changed.get('view') !== undefined) {
        this.bridge.spatial?.disconnect();
        this.hooks.connect2d();
        if (this.viewport.d3) this.scene.rebuildSimulation();
      }
    }
    if (changed.has('renderer') && changed.get('renderer') !== undefined) {
      this.canvasSurface.cancelGestures();
      if (this.host.renderer !== 'canvas') {
        this.canvasSurface.retire();
      }
    }
    // The update that shows a failure does not fetch again, or an offline page would never settle.
    const retry2d = this.host.view === '2d' && !(changed.has('loadFailed') && this.#chunkFailed);
    if (retry2d) this.#ensureSurface();
    if (
      changed.has('layout') &&
      this.host.view === '2d' &&
      this.host.isConnected &&
      this.host.layout === 'force' &&
      !hasD3ForceModules(this.viewport.d3)
    ) {
      this.hooks.connect2d();
    }
    if (retry2d && this.#failedChunks.has('runtime') && !this.libraryLoad && this.host.isConnected) this.hooks.connect2d();
    // Blocked columns render only the error part, which waits on no optional module.
    const needsForce = this.host.layout === 'force' && !hasD3ForceModules(this.viewport.d3);
    this.hooks.setLoading(
      this.host.view === '2d' &&
        !this.hooks.loadFailed() &&
        !this.hooks.graphColumnsBlocked() &&
        (!this.viewport.d3 ||
          !this.reconciler ||
          needsForce ||
          (this.host.layout === 'layered' && !this.bridge.layeredEngine)),
    );
    // Release capture while the canvas and its force simulation are still current.
    if (this.canvasSurface.canvasDragNode && (
      this.hooks.loading() || this.hooks.loadFailed() ||
      this.hooks.graphColumnsBlocked() || this.catalog.navigatorOnly || this.catalog.sourceDiagramBlocked ||
      (changed.has('graphSource') && (changed.get('graphSource') !== undefined) !== this.catalog.sourceMode)
    )) this.canvasSurface.cancelGestures();
    this.#announceBlockedColumns();
    if (changed.has('height') || changed.has('width')) this.viewport.syncRequestedHeightVar();
    if (changed.has('fitTo') && this.host.fitTo !== 'container') this.hooks.setContainerSize(null);
    if (this.host.fitTo === 'container' && !this.hooks.containerSize()) this.viewport.measureHostBox();
    const explicitRefresh = this.hooks.consumeExplicitRefresh();
    // The SVG runtime can project controlled state onto the existing drawing. A style
    // invalidation can change which links are interactive even without a new edge list.
    const svg = this.host.renderer === 'svg' && this.host.view === '2d';
    this.reuseDrawing =
      !explicitRefresh &&
      (!svg || (!sourceSceneChanged && this.scene.navigableLinksCache !== undefined)) &&
      changed.size > 0 &&
      [...changed.keys()].every((key) =>
        key === 'activeGraphItem' || key === 'graphLiveText' ||
        (svg && (key === 'selectedNodeIds' || key === 'selectedEdgeIds' || key === 'dimmedNodeIds' || key === 'dimmedEdgeIds'))
      );
    this.paintUpdate =
      explicitRefresh ||
      ![...changed.keys()].every((key) =>
        [
          'activeGraphItem',
          'graphLiveText',
          'selectedNodeIds',
          'selectedEdgeIds',
          'dimmedNodeIds',
          'dimmedEdgeIds',
          'minZoom',
          'maxZoom',
          'camera',
          'focusNodeId',
          'selectionMode',
        ].includes(String(key)),
      );
    if (this.paintUpdate) {
      const geometryOnly =
        !explicitRefresh &&
        [...changed.keys()].every((key) => ['width', 'height', 'containerSize', 'fitTo'].includes(String(key)));
      if (geometryOnly) {
        for (const value of this.scene.resolvedCssColorCache.keys()) {
          if (!/^(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%+/-]+\))$/i.test(value)) {
            this.scene.resolvedCssColorCache.delete(value);
          }
        }
      } else {
        this.scene.resolvedCssColorCache.clear();
      }
    }
    if (this.paintUpdate) this.scene.navigableLinksCache = undefined;
    this.hooks.syncGraphHostRole();
    if (
      !this.#isMounting &&
      this.host.view === '2d' &&
      (changed.has('nodeRenderer') || changed.has('view')) &&
      this.host.nodeRenderer != null
    ) {
      this.hooks.scheduleAfterUpdate(() => {
        if (this.host.isConnected && this.host.view === '2d' && this.host.nodeRenderer != null) {
          this.announcements.announceAssertive(this.messages.localize('graphCustomNodesUnavailable'));
        }
      }, 'graph-custom-nodes-unavailable');
    }
    if (
      !this.#isMounting &&
      this.host.view === '2d' &&
      (changed.has('glow') || changed.has('view')) &&
      this.host.glow === true
    ) {
      this.hooks.scheduleAfterUpdate(() => {
        if (this.host.isConnected && this.host.view === '2d' && this.host.glow === true) {
          this.announcements.announceAssertive(this.messages.localize('graphGlowUnavailable'));
        }
      }, 'graph-glow-unavailable');
    }
    if (this.host.view !== '2d') {
      this.bridge.spatial?.prepare();
      if (this.host.focusNodeId == null) {
        this.lastAppliedFocusNodeId = null;
      } else if (
        !this.catalog.sourceMode &&
        this.host.focusNodeId !== this.lastAppliedFocusNodeId &&
        this.bridge.spatial?.focusNode(this.host.focusNodeId)
      ) {
        this.lastAppliedFocusNodeId = this.host.focusNodeId;
      }
      this.#isMounting = false;
      return;
    }
    const wasMounting = this.#isMounting;
    this.#isMounting = false;
    this.reconciler?.reconcileWillUpdate(changed, sourceSceneChanged, wasMounting);
  }

  updated(changed: PropertyValues): void {
    if (changed.has('view') || changed.has('renderer')) this.#watchVisibility();
    if (this.hooks.loadFailed() || this.host.view !== '2d') this.viewport.finishDeferredCamera(false);
    if (this.host.isConnected && this.hooks.loading() && this.host.view === '2d') ensureLazyChildren(this.host, 'graph');
    if (this.catalog.sourceMode) ensureLazyChildren(this.host, GRAPH_CHILDREN, true);
    this.catalog.afterUpdate();
    if (
      this.catalog.sourceMode &&
      this.host.focusNodeId &&
      this.host.focusNodeId !== this.lastAppliedFocusNodeId &&
      (!this.hooks.loading() || this.host.view !== '2d')
    ) {
      this.hooks.scheduleAfterUpdate(() => {
        const id = this.host.focusNodeId;
        if (
          this.catalog.sourceMode &&
          id &&
          id !== this.lastAppliedFocusNodeId &&
          (!this.hooks.loading() || this.host.view !== '2d')
        ) {
          this.lastAppliedFocusNodeId = id;
          void this.hooks.focusNode(id);
        }
      }, 'graph-source-focus');
    }
    if (!this.host.isConnected) {
      for (const [key, previous] of changed) {
        if (!this.#detachedGraphChanges.has(key)) this.#detachedGraphChanges.set(key, previous);
      }
      return;
    }
    if (this.host.view !== '2d') {
      this.host.setAttribute('aria-busy', 'false');
      this.bridge.spatial?.update(this.paintUpdate);
      return;
    }
    this.host.setAttribute('aria-busy', String(this.hooks.loading()));

    const liveText = this.hooks.graphLiveText();
    const announceGraphText = this.#graphAnnouncementsReady && changed.has('graphLiveText') && liveText !== '';
    if (!this.hooks.loading() && !this.hooks.loadFailed()) this.#graphAnnouncementsReady = true;
    if (announceGraphText) this.announcements.announcePolite(liveText);
    if (changed.has('loadFailed') && changed.get('loadFailed') !== undefined && this.hooks.loadFailed()) {
      this.announcements.announceAssertive(
        this.messages.localize(
          this.loadFailureMessageKey === 'graphMissingLibrary'
            ? 'graphMissingLibrary'
            : 'graphSourceSceneError',
        ),
      );
    }

    if (changed.has('fitTo') || changed.has('renderer')) this.viewport.syncHostResizeObserver();
    this.reconciler?.reconcileUpdated(changed, this.reuseDrawing, this.paintUpdate);
  }
}
