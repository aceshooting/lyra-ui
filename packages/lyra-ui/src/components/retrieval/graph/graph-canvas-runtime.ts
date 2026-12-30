import { OwnedFrame } from '../../../internal/owned-timer.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { hullPathD } from './graph-hull.js';
import {
  BITMAP_CACHE_SETTLE_MS,
  LabelGrid,
  SpatialPickGrid,
  ViewportBitmapCache,
  drawPickingScene,
  minimumPickTarget,
  pickTargetAt,
  type CanvasScene,
  type PickingScene,
} from './graph-canvas.js';
import { finiteRange } from '../../../internal/numbers.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { admittedLinkDash, ownGraphText, sanitizeNodeColor, shapeHalfSide, type LyraGraphCommunity } from './graph-model.js';
import type { GraphHost, GraphMessages, LyraGraphPickKind } from './graph-host.js';
import { type GraphScene, type SimNode, type SimLink, FOCUS_HALO_PADDING, NODE_LABEL_MIN_ZOOM, identitySet } from './graph-scene.js';
import type { GraphViewport } from './graph-viewport.js';
import type { GraphActions } from './graph-actions.js';

/** As the SVG style of `[part="link"][data-dangling]`. */
const DANGLING_DASH: readonly number[] = [2, 2];

interface ShownScene {
  nodes: readonly SimNode[];
  links: readonly SimLink[];
  communities: ReturnType<GraphScene['visibleCommunities']>;
}

const EMPTY_SCENE: ShownScene = { nodes: [], links: [], communities: [] };

/** Lazily loaded 2D canvas runtime: visible & picking canvases, offscreen viewport bitmap cache, and pointer gestures. */
export class GraphCanvasRuntime {
  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly messages: GraphMessages,
    private readonly canvasElement: () => HTMLCanvasElement | undefined,
  ) {}

  get #canvasEl(): HTMLCanvasElement | undefined { return this.canvasElement(); }

  canvasCtx?: CanvasRenderingContext2D;
  /** Offscreen hit-test canvas matching the visible canvas size and camera. */
  pickCanvas?: HTMLCanvasElement;
  private pickCtx?: CanvasRenderingContext2D | null;
  private stopCanvasDpr?: () => void;
  readonly canvasDrawFrame = new OwnedFrame(this.host);
  /** An offscreen draw request becomes one catch-up frame on the next visible intersection. */
  canvasDrawPending = false;
  /** What the canvas shows. New data replaces the scene at once, but the picture a frame later. */
  #drawn?: ShownScene;
  /** Before the first picture that is the present scene. */
  get #shown(): ShownScene {
    return this.#drawn ?? this.#present;
  }
  get #present(): ShownScene {
    return { nodes: this.scene.simNodes, links: this.scene.navigableLinks(), communities: this.scene.visibleCommunities() };
  }
  #drawsPresent(): boolean {
    const drawn = this.#drawn, { nodes, links, communities } = this.#present;
    return drawn?.nodes === nodes && drawn.links === links && drawn.communities === communities;
  }
  pickDirty = true;
  canvasTooltipEl?: HTMLDivElement;
  /** Pick colors index the same hulls, links and nodes in the same order as drawPickingScene(). */
  private pickItems: (
    | {
        kind: 'hull';
        entry: { community: LyraGraphCommunity; members: SimNode[] };
      }
    | { kind: Extract<LyraGraphPickKind, 'link'>; link: SimLink }
    | { kind: Extract<LyraGraphPickKind, 'node'>; node: SimNode }
  )[] = [];
  /** The targets last painted on the picking canvas, index for index with `pickItems`. */
  #pickScene: PickingScene = { hulls: [], links: [], nodes: [] };
  canvasDragNode?: SimNode;
  #dragStart?: { x: number; y: number; source: GraphHost['graphSource'] };
  canvasPointerId?: number;
  readonly #canvasDragFrame = new OwnedFrame(this.host);
  private pendingCanvasDrag?: { x: number; y: number };

  canvasPointerDownAt?: { x: number; y: number };
  #canvasPointerDownId?: number;
  /** Coalesce pointermove to one bounding-box read and pick-pixel readback per frame. */
  pendingHover?: { x: number; y: number };
  readonly hoverFrame = new OwnedFrame(this.host);
  /** Cache world-space paint across camera changes. Ticks refresh coordinates in place. */
  canvasScene?: CanvasScene;
  /** Rebuild on crossing the edge or node label zoom thresholds, which affect scene contents. */
  #canvasSceneHasEdgeLabels = false;
  #pointerBoundCanvas?: HTMLCanvasElement;
  #labelGridDirty = true;
  #pickGrid?: SpatialPickGrid;
  #pickGridRevision = -1;
  readonly #bitmapCache = new ViewportBitmapCache();
  #panZoomActive = false;
  #panZoomSettleTimer?: ReturnType<typeof globalThis.setTimeout>;

  #clearPanZoomSettle(): void {
    if (this.#panZoomSettleTimer !== undefined) {
      globalThis.clearTimeout(this.#panZoomSettleTimer);
      this.#panZoomSettleTimer = undefined;
    }
    this.#panZoomActive = false;
  }

  #schedulePanZoomSettle(): void {
    this.#panZoomActive = true;
    if (this.#panZoomSettleTimer !== undefined) {
      globalThis.clearTimeout(this.#panZoomSettleTimer);
    }
    this.#panZoomSettleTimer = globalThis.setTimeout(() => {
      this.#panZoomSettleTimer = undefined;
      this.#panZoomActive = false;
      this.#bitmapCache.releaseLabels();
      if (
        this.#bitmapCache.needsSettleRepaint() &&
        this.host.isConnected &&
        this.host.view === '2d' &&
        this.host.renderer === 'canvas'
      ) {
        this.#bitmapCache.invalidate();
        this.scheduleCanvasDraw();
      }
    }, BITMAP_CACHE_SETTLE_MS);
  }

  /** Building the scene and reusing a cached scene must apply the same node-label gate. */
  canvasNodeLabelsVisible(): boolean {
    const mode = this.scene.resolvedNodeLabelsMode;
    if (mode === 'none') return false;
    if (mode === 'zoom') return this.viewport.canvasCamera.k >= NODE_LABEL_MIN_ZOOM;
    return true; // 'always' -- an unrecognized attribute value also fails open to visible.
  }

  // Surface setup and paint.

  setUpCanvasSurface(): void {
    this.canvasCtx = this.#canvasEl!.getContext('2d') ?? undefined;
    this.ensureCanvasOwnerRealm();
    // The resize observer may already be armed for container fit. Re-observing would deliver a
    // duplicate initial resize and invalidate a freshly drawn scene.
    this.viewport.syncHostResizeObserver();
    this.watchCanvasDpr();
    this.canvasTooltipEl =
      (this.host.renderRoot.querySelector('[part="tooltip"]') as HTMLDivElement) ??
      undefined;
    // Register pointer handlers first so node double-clicks can stop d3’s double-click zoom on
    // the same canvas. Background double-clicks still reach d3.
    this.#bindCanvasPointer();
    this.bindCanvasZoom();
  }

  ensureCanvasOwnerRealm(): void {
    const ownerDocument = this.host.ownerDocument;
    if (this.scene.edgeLabelMeasureCanvas?.ownerDocument !== ownerDocument) {
      this.scene.edgeLabelMeasureCanvas = undefined;
      this.scene.edgeLabelMeasureCtx = undefined;
      this.scene.edgeLabelWidthCache.clear();
    }
    if (!this.pickCanvas && this.host.renderer !== 'canvas') return;
    if (this.pickCanvas?.ownerDocument === ownerDocument) return;
    this.#bitmapCache.dispose();
    this.pickCanvas = ownerDocument.createElement('canvas');
    this.pickCtx = this.pickCanvas.getContext('2d', {
      willReadFrequently: true,
    });
    this.pickDirty = true;
  }

  /** A force rebuild carries pins by id, even when the data objects change. */
  get canvasDragInvalid(): boolean {
    const dragged = this.canvasDragNode;
    return !!dragged && (
      this.host.view !== '2d' || this.host.renderer !== 'canvas' || this.host.layout !== 'force' ||
      this.host.graphSource !== this.#dragStart?.source ||
      (this.host.graphSource === undefined && this.host.graphColumns !== undefined) ||
      !this.scene.visibleNodes().some(node => node.id === dragged.id)
    );
  }

  cancelGestures(): void {
    this.finishCanvasNodeDrag(undefined, true, false);
    this.takeCanvasPointerDown();
    this.viewport.isDragging = false;
    this.viewport.isPanning = false;
  }

  stopDprWatch(): void {
    this.stopCanvasDpr?.();
    this.stopCanvasDpr = undefined;
  }

  cancelFrames(): void {
    this.#clearPanZoomSettle();
    this.canvasDrawFrame.cancel();
    this.hoverFrame.cancel();
    this.pendingHover = undefined;
    this.actions.canvasHover = undefined;
  }

  /** Frees offscreen buffers and scene mirrors while keeping the live surface re-armable. */
  releaseOffscreenResources(): void {
    this.#clearPanZoomSettle();
    this.#bitmapCache.dispose();
    this.canvasScene = undefined;
    this.#labelGridDirty = true;
    this.pickDirty = true;
    this.pickItems = [];
    this.#pickScene = { hulls: [], links: [], nodes: [] };
    this.#canvasNodesById.clear();
    this.#canvasLinksById.clear();
    this.#canvasLabelNodes = [];
    this.#canvasExpandableNodes = [];
    this.#pickGrid = undefined;
    this.#pickGridRevision = -1;
    if (this.pickCanvas) {
      this.pickCanvas.width = 0;
      this.pickCanvas.height = 0;
    }
  }

  /** Full teardown on confirmed disconnect so the detached element and canvases can be GC'd. */
  releaseDetachedResources(): void {
    this.retire();
    this.#unbindCanvasPointer();
    this.canvasCtx = undefined;
    this.canvasTooltipEl = undefined;
    this.pickCanvas = undefined;
    this.pickCtx = undefined;
  }

  /** Renderer replacement discards pending paint and drag state as well. */
  retire(): void {
    this.releaseOffscreenResources();
    this.stopDprWatch();
    this.canvasDrawFrame.cancel();
    this.canvasDrawPending = false;
    this.#canvasDragFrame.cancel();
    this.pendingCanvasDrag = undefined;
    this.hoverFrame.cancel();
    this.pendingHover = undefined;
    this.#drawn = undefined;
  }

  watchCanvasDpr(): void {
    this.stopCanvasDpr?.();
    this.stopCanvasDpr = watchDevicePixelRatio(this.host.ownerDocument.defaultView, () => this.markCanvasDirty());
  }

  markCanvasDirty(): void {
    this.#clearPanZoomSettle();
    this.#bitmapCache.invalidate();
    this.canvasScene = undefined;
    this.pickDirty = true;
    this.scheduleCanvasDraw();
  }

  /** Camera changes preserve world-space paint. The pick pixels bake in the transform. */
  markCanvasCameraDirty(): void {
    this.pickDirty = true;
    this.scheduleCanvasDraw();
  }

  scheduleCanvasDraw(): void {
    if (this.host.view !== '2d') return;
    // Gate world, camera and cursor redraws together, including offscreen catch-up.
    if (!this.viewport.visible || this.host.ownerDocument.hidden) {
      this.canvasDrawFrame.cancel();
      this.canvasDrawPending = true;
      // Replaced data is not kept for a picture nobody sees.
      if (this.#drawn && this.#drawn !== EMPTY_SCENE &&
        (this.#drawn.nodes !== this.scene.simNodes || !this.#drawsPresent())) {
        this.#drawn = EMPTY_SCENE;
        this.cancelFrames();
        this.cancelGestures();
        this.updateCanvasTooltip(undefined, 0, 0);
        this.releaseOffscreenResources();
      }
      return;
    }
    this.canvasDrawPending = false;
    if (this.canvasDrawFrame.pending || !this.viewport.ownerWindow) return;
    this.canvasDrawFrame.schedule(() => this.drawCanvas());
  }

  #canvasNodesById = new Map<string, CanvasScene['nodes'][number]>();
  #canvasLinksById = new Map<string, CanvasScene['links'][number]>();
  #canvasLabelNodes: SimNode[] = [];
  #canvasExpandableNodes: SimNode[] = [];

  refreshCanvasGeometry(scene: CanvasScene): void {
    this.#clearPanZoomSettle();
    this.#bitmapCache.invalidate();
    const { simNodes, simLinks } = this.scene;
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i]!;
      scene.nodes[i]!.x = node.x ?? 0;
      scene.nodes[i]!.y = node.y ?? 0;
    }
    for (let i = 0; i < simLinks.length; i++)
      this.scene.writeLinkCoordinates(simLinks[i]!, scene.links[i]!);
    // buildCanvasScene() appends the dangling stubs after the resolved links.
    this.scene.danglingLinks.forEach((link, i) => {
      this.scene.writeLinkCoordinates(link, scene.links[simLinks.length + i]!);
    });
    for (let i = 0; i < this.#canvasLabelNodes.length; i++) {
      const node = this.#canvasLabelNodes[i]!;
      scene.nodeLabels[i]!.x = (node.x ?? 0) + this.scene.nodeRadius(node) + 2;
      scene.nodeLabels[i]!.y = node.y ?? 0;
    }
    this.#labelGridDirty = true;
    for (let i = 0; i < this.#canvasExpandableNodes.length; i++) {
      const node = this.#canvasExpandableNodes[i]!;
      const indicator = scene.expandIndicators![i]!;
      indicator.x = node.x ?? 0;
      indicator.y = node.y ?? 0;
    }
    const communities = this.scene.visibleCommunities();
    for (let i = 0; i < communities.length; i++)
      scene.hulls[i]!.d = hullPathD(this.scene.communityHull(communities[i]!.members));
    const focus = this.host.focusNodeId == null ? undefined : this.scene.simNodeById.get(this.host.focusNodeId);
    if (focus && scene.focusHalo) {
      scene.focusHalo.x = focus.x ?? 0;
      scene.focusHalo.y = focus.y ?? 0;
    }
    // Edge label visibility depends on the current edge length, while its paint does not.
    scene.edgeLabels.length = 0;
    if (this.host.withEdgeLabels && this.viewport.canvasCamera.k >= this.scene.safeEdgeLabelMinZoom) {
      for (const link of simLinks) {
        const label = ownGraphText(link, 'label');
        if (!label || this.scene.edgeLabelTooLong(link, label)) continue;
        scene.edgeLabels.push({ ...this.scene.edgeLabelPosition(link), text: label });
      }
    }
  }

  buildCanvasScene(cs: CSSStyleDeclaration): CanvasScene {
    const { simNodes, simLinks } = this.scene;
    this.#canvasLabelNodes = simNodes.filter((node) => Boolean(ownGraphText(node, 'label')));
    this.#canvasExpandableNodes = simNodes.filter((node) => node.expandable);
    return this.scene.withCanvasColorResolver((resolveColor) => {
      const hullFillDefault =
        cs.getPropertyValue('--lr-graph-hull-fill').trim() ||
        cs.getPropertyValue('--lr-color-brand').trim();
      const hulls = this.scene.visibleCommunities().map((entry) => ({
        d: hullPathD(this.scene.communityHull(entry.members)),
        fill: resolveColor(
          sanitizeNodeColor(entry.community.color) ?? hullFillDefault
        ),
      }));
      const selectedNodes = identitySet(this.host.selectedNodeIds);
      const dimmedNodes = identitySet(this.host.dimmedNodeIds);
      const selectedLinks = identitySet(this.host.selectedEdgeIds);
      const dimmedLinks = identitySet(this.host.dimmedEdgeIds);
      const hasSelectedLinks = selectedLinks.size > 0;
      const hasDimmedLinks = dimmedLinks.size > 0;
      const hasSelectedNodes = selectedNodes.size > 0;
      const hasDimmedNodes = dimmedNodes.size > 0;
      const linkColorDefault =
        cs.getPropertyValue('--lr-graph-edge-color').trim() ||
        cs.getPropertyValue('--lr-color-border').trim();
      const linkKeys: string[] = new Array(simLinks.length);
      const links: CanvasScene['links'] = simLinks.map((l, index) => {
        const coords = this.scene.linkCoordinates(l);
        const own = sanitizeNodeColor(l.color);
        const key = this.scene.linkKey(l);
        linkKeys[index] = key;
        return {
          x1: coords.x1,
          y1: coords.y1,
          x2: coords.x2,
          y2: coords.y2,
          color: resolveColor(own ?? linkColorDefault),
          width: this.scene.safeLinkWidth(l),
          dash: admittedLinkDash(l.dash),
          directed: l.directed,
          selected: hasSelectedLinks && selectedLinks.has(key),
          dimmed: hasDimmedLinks && dimmedLinks.has(key),
        };
      });
      const stubColor = resolveColor(linkColorDefault);
      for (const l of this.scene.danglingLinks) {
        links.push({ ...this.scene.linkCoordinates(l), color: stubColor, width: 1.5, dash: DANGLING_DASH, dimmed: true });
      }
      const edgeLabels =
        this.host.withEdgeLabels && this.viewport.canvasCamera.k >= this.scene.safeEdgeLabelMinZoom
          ? simLinks.flatMap((l) => {
              const label = ownGraphText(l, 'label');
              if (!label || this.scene.edgeLabelTooLong(l, label)) return [];
              const pos = this.scene.edgeLabelPosition(l);
              return [{ x: pos.x, y: pos.y, text: label }];
            })
          : [];
      const nodeFillDefault =
        cs.getPropertyValue('--lr-graph-node-fill').trim() ||
        cs.getPropertyValue('--lr-color-brand').trim();
      const nodes = simNodes.map((n) => {
        const fill = this.scene.nodeFill(n);
        return {
          x: n.x ?? 0,
          y: n.y ?? 0,
          r: this.scene.nodeRadius(n),
          shape: this.scene.nodeShape(n),
          fill: resolveColor(fill ?? nodeFillDefault),
          selected: hasSelectedNodes && selectedNodes.has(n.id),
          dimmed: hasDimmedNodes && dimmedNodes.has(n.id),
        };
      });
      const degreeById = new Map<string, number>();
      for (let i = 0; i < simLinks.length; i++) {
        const l = simLinks[i]!;
        const sId = (l.source as SimNode).id;
        const tId = (l.target as SimNode).id;
        degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
        if (tId !== sId) degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);
      }
      const hoveredNodeId = this.actions.canvasHover?.kind === 'node' ? this.actions.canvasHover.id : undefined;
      const nodeLabels = simNodes.flatMap((n) => {
        const label = ownGraphText(n, 'label');
        if (!label) return [];
        const r = this.scene.nodeRadius(n);
        const hovered = hoveredNodeId === n.id;
        const priority =
          (hovered ? 500_000 : 0) +
          (degreeById.get(n.id) ?? 0) * 100 +
          r;
        return [
          {
            x: (n.x ?? 0) + r + 2,
            y: n.y ?? 0,
            text: label,
            priority,
            selected: hasSelectedNodes && selectedNodes.has(n.id),
          },
        ];
      });
      this.#labelGridDirty = false;
      const expandIndicators = simNodes
        .filter((n) => n.expandable)
        .map((n) => ({ x: n.x ?? 0, y: n.y ?? 0, r: this.scene.nodeRadius(n) }));
      const focusNode =
        this.host.focusNodeId != null
          ? this.scene.simNodeById.get(this.host.focusNodeId)
          : undefined;
      const parseOpacity = (raw: string, fallback: number): number =>
        finiteRange(raw === '' ? Number.NaN : Number(raw), fallback, 0, 1);
      const scene: CanvasScene = {
        hulls,
        links,
        edgeLabels,
        nodes,
        nodeLabels,
        labelGrid: nodeLabels.length > 0
          ? new LabelGrid(nodeLabels, this.scene.layoutRevision)
          : undefined,
        expandIndicators,
        focusHalo: focusNode
          ? {
              x: focusNode.x ?? 0,
              y: focusNode.y ?? 0,
              r: this.scene.nodeRadius(focusNode) + FOCUS_HALO_PADDING,
            }
          : undefined,
        showNodeLabels: this.canvasNodeLabelsVisible(),
        nodeLabelsFollowZoom: this.scene.resolvedNodeLabelsMode === 'zoom',
        haloColor: resolveColor(
          this.viewport.ownerWindow?.matchMedia?.('(forced-colors: active)').matches
            ? 'CanvasText'
            : cs.getPropertyValue('--lr-graph-focus-halo-color').trim() ||
                cs.getPropertyValue('--lr-color-brand').trim()
        ),
        selectedColor: resolveColor(
          cs.getPropertyValue('--lr-graph-selected-color').trim() ||
            cs.getPropertyValue('--lr-color-success').trim()
        ),
        dimmedOpacity: parseOpacity(cs.getPropertyValue('--lr-graph-dimmed-opacity').trim(), 0.35),
        hullOpacity: parseOpacity(cs.getPropertyValue('--lr-graph-hull-opacity').trim(), 0.12),
        labelColor: resolveColor(cs.getPropertyValue('--lr-color-text').trim()),
        labelHaloColor: resolveColor(
          cs.getPropertyValue('--lr-graph-edge-label-halo').trim() ||
            cs.getPropertyValue('--lr-color-surface').trim()
        ),
        expandBadgeFill: resolveColor(
          cs.getPropertyValue('--lr-color-surface').trim()
        ),
        expandBadgeStroke: resolveColor(
          cs.getPropertyValue('--lr-color-border-strong').trim()
        ),
        font: `${this.scene.edgeLabelFontPx()}px ${
          cs.getPropertyValue('--lr-font').trim() || 'sans-serif'
        }`,
        borderWidths: (['thin', 'medium', 'thick'] as const).map(
          (size, index) =>
            resolveCssTokenLength(cs.getPropertyValue(`--lr-border-width-${size}`).trim(), {
              host: this.host,
            }) ?? index + 1
        ) as [number, number, number],
      };
      this.#canvasNodesById = new Map(simNodes.map((node, index) => [node.id, scene.nodes[index]!]));
      this.#canvasLinksById = new Map(linkKeys.map((key, index) => [key, scene.links[index]!]));
      this.#updateCanvasFocus(scene);
      return scene;
    });
  }

  #updateCanvasFocus(scene: CanvasScene): void {
    const focused = shadowFocusTarget(this.host)?.getAttribute('part') === 'cursor-item';
    const index = focused ? this.scene.normalizedGraphItem() : -1;
    const node = index >= 0 && index < this.scene.linkIndexBase()
      ? this.scene.simNodes[index] : undefined;
    const link = index >= this.scene.linkIndexBase() && index < this.scene.communityIndexBase()
      ? this.scene.navigableLinks()[index - this.scene.linkIndexBase()] : undefined;
    const community = index >= this.scene.communityIndexBase()
      ? this.scene.visibleCommunities()[index - this.scene.communityIndexBase()] : undefined;
    scene.keyboardFocusRing = node
      ? { x: node.x ?? 0, y: node.y ?? 0, r: this.scene.nodeRadius(node) + 4 } : undefined;
    scene.keyboardFocusLink = link
      ? { ...this.scene.linkCoordinates(link), width: this.scene.safeLinkWidth(link) } : undefined;
    scene.keyboardFocusHull = community
      ? { d: hullPathD(this.scene.communityHull(community.members)) } : undefined;
  }

  drawCanvas(): void {
    const canvas = this.#canvasEl;
    if (!canvas || !this.canvasCtx) return;
    const dpr = this.viewport.ownerWindow?.devicePixelRatio || 1;
    const w = canvas.clientWidth || this.viewport.safeWidth;
    const h = canvas.clientHeight || this.viewport.safeHeight;
    const allocation = resolveBoundedCanvasAllocation({
      cssWidth: w, cssHeight: h, desiredScale: dpr, maxDimension: 16_384, maxPixels: 16_777_216,
    });
    if (canvas.width !== allocation.pixelWidth || canvas.height !== allocation.pixelHeight) {
      canvas.width = allocation.pixelWidth;
      canvas.height = allocation.pixelHeight;
      // The picking surface mirrors this backing store; a resize the observer has not reported yet
      // must not leave hit testing on the previous size.
      this.pickDirty = true;
      this.#bitmapCache.invalidate();
    }
    const ctx = this.canvasCtx;
    ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
    if (!this.#drawsPresent()) {
      this.#drawn = this.#present;
      this.pickDirty = true;
      this.pickItems = [];
      this.#pickGrid = undefined;
    }
    // Camera moves reuse the scene unless they cross a label-visibility zoom threshold.
    const edgeLabelsVisible =
      this.host.withEdgeLabels && this.viewport.canvasCamera.k >= this.scene.safeEdgeLabelMinZoom;
    const nodeLabelsVisible = this.canvasNodeLabelsVisible();
    if (!this.canvasScene || this.#canvasSceneHasEdgeLabels !== edgeLabelsVisible) {
      this.canvasScene = this.buildCanvasScene(this.viewport.computedStyle());
      this.#canvasSceneHasEdgeLabels = edgeLabelsVisible;
    } else {
      this.canvasScene.showNodeLabels = nodeLabelsVisible;
      if (
        nodeLabelsVisible &&
        this.canvasScene.nodeLabels.length > 0 &&
        (this.#labelGridDirty || this.canvasScene.labelGrid?.revision !== this.scene.layoutRevision)
      ) {
        this.canvasScene.labelGrid = new LabelGrid(this.canvasScene.nodeLabels, this.scene.layoutRevision);
        this.#labelGridDirty = false;
      }
    }
    this.#updateCanvasFocus(this.canvasScene);
    this.#bitmapCache.draw(
      ctx,
      this.viewport.canvasCamera,
      this.canvasScene,
      { width: w, height: h },
      {
        interactive: this.#panZoomActive && !this.canvasDragNode,
        layoutRevision: this.scene.layoutRevision,
        scaleX: allocation.scaleX,
        scaleY: allocation.scaleY,
        createSurface: typeof OffscreenCanvas === 'function'
          ? undefined
          : (pixelWidth, pixelHeight) => {
              const buffer = this.host.ownerDocument.createElement('canvas');
              buffer.width = pixelWidth;
              buffer.height = pixelHeight;
              return buffer;
            },
      },
    );
  }

  // Picking, pointer interaction and hover feedback.

  #rebuildPickItems(): void {
    const { nodes, links, communities } = this.#shown;
    this.pickItems = [
      ...communities.map((entry) => ({
        kind: 'hull' as const,
        entry,
      })),
      ...links.map((link) => ({ kind: 'link' as const, link })),
      ...nodes.map((node) => ({ kind: 'node' as const, node })),
    ];
  }

  redrawPickCanvas(): void {
    const canvas = this.#canvasEl;
    if (!this.pickCtx || !canvas || !this.pickCanvas) return;
    if (
      this.pickCanvas.width !== canvas.width ||
      this.pickCanvas.height !== canvas.height
    ) {
      this.pickCanvas.width = canvas.width;
      this.pickCanvas.height = canvas.height;
    }
    this.#rebuildPickItems();
    const cssW = canvas.clientWidth || this.viewport.safeWidth;
    const cssH = canvas.clientHeight || this.viewport.safeHeight;
    const scaleX = this.pickCanvas.width / cssW;
    const scaleY = this.pickCanvas.height / cssH;
    this.pickCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    const hulls: PickingScene['hulls'] = [];
    const links: PickingScene['links'] = [];
    const nodes: PickingScene['nodes'] = [];
    for (let i = 0; i < this.pickItems.length; i++) {
      const item = this.pickItems[i]!;
      if (item.kind === 'hull') hulls.push({ d: hullPathD(this.scene.communityHull(item.entry.members)) });
      else if (item.kind === 'link') links.push({ ...this.scene.linkCoordinates(item.link), width: this.scene.safeLinkWidth(item.link) });
      else nodes.push({ x: item.node.x ?? 0, y: item.node.y ?? 0, r: this.scene.nodeRadius(item.node) + 2, shape: this.scene.nodeShape(item.node) });
    }
    this.#pickScene = { hulls, links, nodes };
    drawPickingScene(this.pickCtx, this.viewport.canvasCamera, this.#pickScene, { width: cssW, height: cssH });
    this.pickDirty = false;
  }

  #ensurePickGrid(simNodes: readonly SimNode[], links: readonly SimLink[]): SpatialPickGrid {
    const rev = this.scene.layoutRevision;
    if (this.#pickGrid && this.#pickGridRevision === rev) {
      return this.#pickGrid;
    }
    const nodeEntries = new Array<{ x: number; y: number; r: number }>(simNodes.length);
    for (let i = 0; i < simNodes.length; i++) {
      const node = simNodes[i]!;
      nodeEntries[i] = { x: node.x ?? 0, y: node.y ?? 0, r: this.scene.nodeRadius(node) + 2 };
    }
    const linkEntries = new Array<{ x1: number; y1: number; x2: number; y2: number; halfW: number }>(links.length);
    const coords = { x1: 0, y1: 0, x2: 0, y2: 0 };
    for (let i = 0; i < links.length; i++) {
      const link = links[i]!;
      this.scene.writeLinkCoordinates(link, coords);
      linkEntries[i] = {
        x1: coords.x1,
        y1: coords.y1,
        x2: coords.x2,
        y2: coords.y2,
        halfW: Math.max(this.scene.safeLinkWidth(link) + 6, 8) * 0.5,
      };
    }
    this.#pickGrid = new SpatialPickGrid(nodeEntries, linkEntries, rev);
    this.#pickGridRevision = rev;
    return this.#pickGrid;
  }

  /** Analytical O(1) spatial-grid world-space hit-test used for large graphs (`N+E >= 1000`). */
  #analyticalHitTest(
    clientX: number,
    clientY: number,
  ): (typeof this.pickItems)[number] | undefined {
    const canvas = this.#canvasEl;
    if (!canvas) return undefined;
    const point = this.#canvasLayoutPoint(clientX, clientY);
    const camera = this.viewport.canvasCamera;
    const invK = camera.k > 0 ? 1 / camera.k : 1;
    const wx = (point.x - camera.x) * invK;
    const wy = (point.y - camera.y) * invK;
    const minimum = minimumPickTarget(camera);

    const { nodes: simNodes, links } = this.#shown;
    const grid = this.#ensurePickGrid(simNodes, links);

    // Reverse draw order: topmost node wins over links and hulls.
    const nodeCandidates = grid.queryNodes(wx, wy, minimum * 0.5 * Math.SQRT2);
    for (let k = 0; k < nodeCandidates.length; k++) {
      const node = simNodes[nodeCandidates[k]!]!;
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      const r = Math.max(this.scene.nodeRadius(node) + 2, minimum * 0.5);
      const dx = wx - nx;
      const dy = wy - ny;
      if (Math.abs(dx) > r * Math.SQRT2 || Math.abs(dy) > r * Math.SQRT2) continue;
      const shape = this.scene.nodeShape(node);
      if (shape === 'circle') {
        if (dx * dx + dy * dy <= r * r) return { kind: 'node', node };
      } else if (shape === 'square') {
        const s = shapeHalfSide(r);
        if (Math.abs(dx) <= s && Math.abs(dy) <= s) return { kind: 'node', node };
      } else {
        const d = shapeHalfSide(r) * Math.SQRT2;
        if (Math.abs(dx) + Math.abs(dy) <= d) return { kind: 'node', node };
      }
    }

    const linkCandidates = grid.queryLinks(wx, wy, minimum * 0.5);
    const coords = { x1: 0, y1: 0, x2: 0, y2: 0 };
    for (let k = 0; k < linkCandidates.length; k++) {
      const link = links[linkCandidates[k]!]!;
      this.scene.writeLinkCoordinates(link, coords);
      const halfW = Math.max(this.scene.safeLinkWidth(link) + 6, 8, minimum) * 0.5;
      const minX = (coords.x1 < coords.x2 ? coords.x1 : coords.x2) - halfW;
      const maxX = (coords.x1 > coords.x2 ? coords.x1 : coords.x2) + halfW;
      const minY = (coords.y1 < coords.y2 ? coords.y1 : coords.y2) - halfW;
      const maxY = (coords.y1 > coords.y2 ? coords.y1 : coords.y2) + halfW;
      if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;
      const lx = coords.x2 - coords.x1;
      const ly = coords.y2 - coords.y1;
      const lenSq = lx * lx + ly * ly;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((wx - coords.x1) * lx + (wy - coords.y1) * ly) / lenSq)) : 0;
      const px = coords.x1 + lx * t - wx;
      const py = coords.y1 + ly * t - wy;
      if (px * px + py * py <= halfW * halfW) return { kind: 'link', link };
    }
    return undefined;
  }

  /** The item the canvas shows at a point, also when newer data no longer has it. */
  hitTest(
    clientX: number,
    clientY: number
  ): (typeof this.pickItems)[number] | undefined {
    const canvas = this.#canvasEl;
    if (!canvas || !this.pickCtx) return undefined;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return undefined;
    const shown = this.#shown;
    if (shown === EMPTY_SCENE) return undefined;
    if (
      this.pickDirty &&
      shown.nodes.length + shown.links.length >= 1000 &&
      shown.communities.length === 0
    ) {
      return this.#analyticalHitTest(clientX, clientY);
    }
    if (this.pickDirty) this.redrawPickCanvas();
    const x = (clientX - rect.left) * this.pickCtx.canvas.width / rect.width;
    const y = (clientY - rect.top) * this.pickCtx.canvas.height / rect.height;
    if (
      x < 0 ||
      y < 0 ||
      x >= this.pickCtx.canvas.width ||
      y >= this.pickCtx.canvas.height
    )
      return undefined;
    return this.pickItems[pickTargetAt(this.pickCtx, this.viewport.canvasCamera, this.#pickScene, x, y)];
  }

  /** The present item for one the canvas shows, if the newest data still has it. */
  #presentItem(hit: (typeof this.pickItems)[number] | undefined): (typeof this.pickItems)[number] | undefined {
    if (hit?.kind === 'node') {
      const node = this.scene.simNodeById.get(hit.node.id);
      return node && { kind: 'node', node };
    }
    if (hit?.kind === 'link') {
      const links = this.scene.navigableLinks();
      if (links === this.#shown.links) return hit;
      const ends = ({ source, target }: SimLink) => [(source as SimNode).id, (target as SimNode).id].join('\0');
      const link = links.find((entry) => this.scene.linkKey(entry) === this.scene.linkKey(hit.link) && ends(entry) === ends(hit.link));
      return link && { kind: 'link', link };
    }
    const entry = hit && this.scene.visibleCommunities().find(({ community }) => community.id === hit.entry.community.id);
    return entry && { kind: 'hull', entry };
  }

  bindCanvasZoom(): void {
    const canvas = this.#canvasEl;
    if (!this.viewport.d3 || !canvas) return;
    // A fresh <canvas> starts at d3-zoom's identity: mirror its own transform rather than carrying
    // the camera of a surface a renderer or view switch replaced.
    const transform = this.viewport.d3.zoomTransform(canvas);
    this.viewport.canvasCamera = { k: transform.k, x: transform.x, y: transform.y };
    const zoomBehavior = this.viewport.createZoom<HTMLCanvasElement>((transform) => {
      this.viewport.canvasCamera = {
        k: transform.k,
        x: transform.x,
        y: transform.y,
      };
      if (this.viewport.isPanning || this.viewport.isCameraTweening) {
        this.#schedulePanZoomSettle();
      } else {
        this.#clearPanZoomSettle();
        this.#bitmapCache.invalidate();
      }
      this.markCanvasCameraDirty();
      this.viewport.scheduleViewportChange();
    });
    // Pointer events precede compatibility events. Suppress d3 pan for a claimed node drag while
    // preserving wheel and double-click zoom.
    zoomBehavior.filter?.((event) => {
      if (this.canvasDragNode && (event.type === 'mousedown' || event.type === 'touchstart')) return false;
      return (!event.ctrlKey || event.type === 'wheel') && !event.button;
    });
    this.viewport.zoomBehavior = zoomBehavior as unknown as typeof this.viewport.zoomBehavior;
    this.viewport.d3
      .select<HTMLCanvasElement, unknown>(canvas)
      .call(zoomBehavior);
  }

  #unbindCanvasPointer(): void {
    const canvas = this.#pointerBoundCanvas;
    if (!canvas) return;
    this.#pointerBoundCanvas = undefined;
    canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    canvas.removeEventListener('pointerup', this.#onCanvasPointerUp);
    canvas.removeEventListener('pointercancel', this.#onCanvasPointerCancel);
    canvas.removeEventListener('lostpointercapture', this.#onCanvasLostPointerCapture);
    canvas.removeEventListener('pointerleave', this.#onCanvasPointerLeave);
    canvas.removeEventListener('dblclick', this.onCanvasDblClick);
    canvas.removeEventListener('contextrestored', this.#onContextRestored);
  }

  #bindCanvasPointer(): void {
    const canvas = this.#canvasEl!;
    if (this.#pointerBoundCanvas === canvas) return;
    this.#pointerBoundCanvas = canvas;
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('pointerup', this.#onCanvasPointerUp);
    canvas.addEventListener('pointercancel', this.#onCanvasPointerCancel);
    canvas.addEventListener(
      'lostpointercapture',
      this.#onCanvasLostPointerCapture
    );
    canvas.addEventListener('pointerleave', this.#onCanvasPointerLeave);
    canvas.addEventListener('dblclick', this.onCanvasDblClick);
    canvas.addEventListener('contextrestored', this.#onContextRestored);
  }

  /** A restored context comes back empty. */
  #onContextRestored = (): void => this.markCanvasDirty();

  private onCanvasPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return; // primary button only, matching native `click`'s own semantics
    // Another finger must not take over a node drag: the first one would never release its node.
    if (this.canvasDragNode && this.canvasPointerId !== e.pointerId) return;
    this.canvasPointerDownAt = { x: e.clientX, y: e.clientY };
    this.#canvasPointerDownId = e.pointerId;
    if (this.host.layout !== 'force') return; // drag disabled in layered and preset modes, same as svg mode
    const hit = this.#presentItem(this.hitTest(e.clientX, e.clientY));
    if (hit?.kind === 'node') {
      // A node drag is a user camera gesture too: like a pan, it ends any camera tween, which
      // would otherwise keep re-framing the node under the pointer.
      this.viewport.cancelCameraTween();
      this.#clearPanZoomSettle();
      this.#bitmapCache.invalidate();
      // The settle pass that would have repainted is cancelled, and a press alone draws nothing.
      if (this.#bitmapCache.needsSettleRepaint()) this.scheduleCanvasDraw();
      this.canvasDragNode = hit.node;
      this.#dragStart = hit.node.x != null && hit.node.y != null
        ? { x: hit.node.x, y: hit.node.y, source: this.host.graphSource } : undefined;
      this.canvasPointerId = e.pointerId;
      capturePointer(this.#canvasEl!, e.pointerId);
      hit.node.fx = hit.node.x;
      hit.node.fy = hit.node.y;
      this.scene.startForceDrag();
    }
  };

  onCanvasPointerMove = (e: PointerEvent): void => {
    if (this.canvasDragNode && this.canvasPointerId === e.pointerId) {
      this.pendingCanvasDrag = { x: e.clientX, y: e.clientY };
      if (!this.#canvasDragFrame.pending) this.#canvasDragFrame.schedule(() => this.flushCanvasDrag());
      return;
    }
    // Read back only the latest hover position once per frame.
    this.scene.pauseLargeForceForHover();
    this.pendingHover = { x: e.clientX, y: e.clientY };
    if (this.hoverFrame.pending) return;
    this.hoverFrame.schedule(() => {
      const pending = this.pendingHover;
      this.pendingHover = undefined;
      if (!pending) return;
      if (this.#canvasHoverSuppressed()) return;
      // During force ticks a fresh pick buffer would be stale by the next frame. Resume hover
      // picking on the next pointermove after settling.
      if (this.pickDirty && this.#simulationIsTicking()) return;
      const hit = this.#presentItem(this.hitTest(pending.x, pending.y));
      this.updateCanvasTooltip(hit, pending.x, pending.y);
      this.updateCanvasHover(hit);
    });
  };

  /** Mirror d3’s alpha threshold, including reheated drags and synchronous seeded settles. */
  #simulationIsTicking(): boolean {
    return (
      this.scene.simulation != null &&
      this.scene.simulation.alpha() > this.scene.simulation.alphaMin()
    );
  }

  #onCanvasPointerUp = (e: PointerEvent): void => {
    // Even a plain click starts a node drag. Release it first, then use the same distance
    // threshold for all clicks.
    this.finishCanvasNodeDrag(e.pointerId);
    const down = this.takeCanvasPointerDown(e.pointerId);
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // a pan/drag gesture, not a click
    const shown = this.hitTest(e.clientX, e.clientY);
    if (!shown) {
      this.actions.clearSelection();
      return;
    }
    const hit = this.#presentItem(shown);
    if (!hit) return;
    if (hit.kind === 'node') this.actions.onNodeClick(hit.node, e);
    else if (hit.kind === 'link') this.actions.onLinkClick(hit.link, e);
    else this.actions.onCommunityClick(hit.entry.community);
  };

  flushCanvasDrag(redraw = true): void {
    this.#canvasDragFrame.cancel();
    const pending = this.pendingCanvasDrag;
    this.pendingCanvasDrag = undefined;
    if (!pending || !redraw || !this.host.isConnected || !this.#canvasEl) return;
    const node = this.canvasDragNode && this.scene.simNodeById.get(this.canvasDragNode.id);
    if (!node) return;
    const point = this.#canvasLayoutPoint(pending.x, pending.y);
    const { x, y, k } = this.viewport.canvasCamera;
    this.scene.moveForceDrag(node, (point.x - x) / k, (point.y - y) / k);
    this.#bitmapCache.invalidate();
    this.markCanvasCameraDirty();
  }

  /**
   * Undo ancestor scaling to convert visual offsets to camera layout pixels in one geometry
   * read.
   */
  #canvasLayoutPoint(clientX: number, clientY: number): { x: number; y: number } {
    const canvas = this.#canvasEl!;
    const rect = canvas.getBoundingClientRect();
    const axis = (visual: number, layout: number) => {
      const scale = visual / layout;
      return layout > 0 && Number.isFinite(scale) && scale > 0 ? scale : 1;
    };
    return {
      x: (clientX - rect.left) / axis(rect.width, canvas.offsetWidth),
      y: (clientY - rect.top) / axis(rect.height, canvas.offsetHeight),
    };
  }

  /** Clear drag state before releasing capture because lostpointercapture can fire synchronously. */
  private finishCanvasNodeDrag(
    pointerId?: number,
    releaseCapture = true,
    redraw = true
  ): void {
    const activePointerId = this.canvasPointerId;
    if (
      activePointerId == null ||
      (pointerId != null && pointerId !== activePointerId)
    )
      return;

    // A release can precede the update that removes the target.
    if (redraw && this.host.isUpdatePending && this.canvasDragInvalid) {
      this.takeCanvasPointerDown();
      redraw = false;
    }
    this.flushCanvasDrag(redraw);
    const node = this.canvasDragNode && this.scene.simNodeById.get(this.canvasDragNode.id);
    const start = this.#dragStart;
    this.#dragStart = undefined;
    this.canvasDragNode = undefined;
    this.canvasPointerId = undefined;
    this.scene.simulation?.alphaTarget(0);
    if (node) {
      // Ticks may already have copied a preview into both the node and its remembered position.
      const x = redraw && this.host.isConnected ? node.fx : start?.x;
      const y = redraw && this.host.isConnected ? node.fy : start?.y;
      if (x != null && y != null) {
        node.x = x; node.y = y;
        node.vx = 0; node.vy = 0;
        const position = this.scene.lastPositionById.get(node.id);
        if (position) { position.x = node.x; position.y = node.y; }
      }
      node.fx = null;
      node.fy = null;
    }

    if (releaseCapture && this.#canvasEl) releasePointer(this.#canvasEl, activePointerId);

    if (redraw) this.markCanvasDirty();
    else {
      this.#bitmapCache.invalidate();
      this.canvasScene = undefined;
      this.pickDirty = true;
    }
  }

  private takeCanvasPointerDown(
    pointerId?: number
  ): { x: number; y: number } | undefined {
    if (pointerId != null && this.#canvasPointerDownId !== pointerId)
      return undefined;
    const down = this.canvasPointerDownAt;
    this.canvasPointerDownAt = undefined;
    this.#canvasPointerDownId = undefined;
    return down;
  }

  #onCanvasPointerCancel = (e: PointerEvent): void => {
    this.finishCanvasNodeDrag(e.pointerId);
    this.takeCanvasPointerDown(e.pointerId);
  };

  #onCanvasLostPointerCapture = (e: PointerEvent): void => {
    this.finishCanvasNodeDrag(e.pointerId, false);
    this.takeCanvasPointerDown(e.pointerId);
  };

  #onCanvasPointerLeave = (): void => {
    // Cancel queued hover so the next frame cannot reopen the tooltip.
    this.pendingHover = undefined;
    this.hoverFrame.cancel();
    this.updateCanvasTooltip(undefined, 0, 0);
    if (this.#canvasHoverSuppressed()) this.actions.canvasHover = undefined;
    else this.updateCanvasHover(undefined);
  };

  #canvasHoverSuppressed(): boolean {
    return (
      !!this.canvasDragNode ||
      this.viewport.isDragging ||
      this.viewport.isPanning ||
      this.viewport.isCameraTweening
    );
  }

  updateCanvasHover(
    hit: (typeof this.pickItems)[number] | undefined
  ): void {
    const next: typeof this.actions.canvasHover =
      hit?.kind === 'node'
        ? { kind: 'node', id: hit.node.id }
        : hit?.kind === 'link'
          ? {
              kind: 'link',
              id: this.scene.linkKey(hit.link),
              detail: this.actions.linkHoverDetail(hit.link),
            }
          : undefined;
    const previous = this.actions.canvasHover;
    if (previous?.kind === next?.kind && previous?.id === next?.id) return;
    // Store identity before listeners can change renderer or disconnect. A rebuilt pick object
    // alone changes nothing.
    this.actions.canvasHover = next;
    this.#bitmapCache.invalidate();
    if (previous?.kind === 'node')
      this.messages.emit('lr-node-leave', { nodeId: previous.id });
    else if (previous?.kind === 'link') this.actions.emitEdgeHover('leave', previous.detail);
    if (
      !this.host.isConnected ||
      this.host.renderer !== 'canvas' ||
      this.actions.canvasHover !== next
    )
      return;
    if (next?.kind === 'node') this.messages.emit('lr-node-enter', { nodeId: next.id });
    else if (next?.kind === 'link') this.actions.emitEdgeHover('enter', next.detail);
  }

  private onCanvasDblClick = (e: MouseEvent): void => {
    const hit = this.hitTest(e.clientX, e.clientY);
    const shown =
      hit?.kind === 'node'
        ? hit.node
        : this.nodeAtCanvasPoint(e.clientX, e.clientY);
    const node = shown && this.scene.simNodeById.get(shown.id);
    if (!node) return; // background dblclick still reaches d3-zoom's own zoom-in, same as svg mode
    // d3 listens on the same canvas, so stopPropagation alone would still zoom.
    e.stopImmediatePropagation();
    this.messages.emit('lr-node-expand', { nodeId: node.id });
  };

  /** Use current simulation geometry if a double-click arrives before the pick canvas repaints. */
  nodeAtCanvasPoint(
    clientX: number,
    clientY: number
  ): SimNode | undefined {
    if (!this.#canvasEl) return undefined;
    const point = this.#canvasLayoutPoint(clientX, clientY);
    const worldX = (point.x - this.viewport.canvasCamera.x) / this.viewport.canvasCamera.k;
    const worldY = (point.y - this.viewport.canvasCamera.y) / this.viewport.canvasCamera.k;
    let closest: SimNode | undefined;
    let closestDistance = Infinity;
    for (const node of this.#shown.nodes) {
      const distance = Math.hypot(
        (node.x ?? 0) - worldX,
        (node.y ?? 0) - worldY
      );
      if (
        distance <= this.scene.nodeRadius(node) + 2 / this.viewport.canvasCamera.k &&
        distance < closestDistance
      ) {
        closest = node;
        closestDistance = distance;
      }
    }
    return closest;
  }

  updateCanvasTooltip(
    hit: (typeof this.pickItems)[number] | undefined,
    clientX: number,
    clientY: number
  ): void {
    if (!this.canvasTooltipEl) return;
    if (!hit || hit.kind === 'hull') {
      if (!this.canvasTooltipEl.hasAttribute('hidden')) this.canvasTooltipEl.setAttribute('hidden', '');
      return;
    }
    const rect = this.#canvasEl!.getBoundingClientRect();
    this.canvasTooltipEl.textContent =
      hit.kind === 'node'
        ? this.scene.nodeTooltipText(hit.node)
        : this.scene.linkTooltipText(hit.link);
    const scale = layoutScale(this.#canvasEl!);
    let left = (clientX - rect.left) / scale.x;
    let top = (clientY - rect.top) / scale.y;
    this.canvasTooltipEl.style.left = `${left}px`;
    this.canvasTooltipEl.style.top = `${top}px`;
    this.canvasTooltipEl.removeAttribute('hidden');
    const tooltipRect = this.canvasTooltipEl.getBoundingClientRect();
    const view = this.viewport.ownerWindow;
    if (!view) return;
    const minLeft = Math.max(0, rect.left);
    const maxRight = Math.min(view.innerWidth, rect.right);
    const minTop = Math.max(0, rect.top);
    const maxBottom = Math.min(view.innerHeight, rect.bottom);
    if (tooltipRect.right > maxRight) left -= (tooltipRect.right - maxRight) / scale.x;
    if (tooltipRect.left < minLeft) left += (minLeft - tooltipRect.left) / scale.x;
    if (tooltipRect.bottom > maxBottom) top -= (tooltipRect.bottom - maxBottom) / scale.y;
    if (tooltipRect.top < minTop) top += (minTop - tooltipRect.top) / scale.y;
    this.canvasTooltipEl.style.left = `${left}px`;
    this.canvasTooltipEl.style.top = `${top}px`;
  }

  /** Bind a new canvas once. Camera APIs share zoomedEl with SVG. Patch cached paint for
   * selection, dimming and focus changes, reserving rebuilds for structural or style changes. */
  applyCanvasInteractions(changed: PropertyValues, paintUpdate: boolean): void {
    if (this.host.renderer !== 'canvas' || !this.#canvasEl) return;
    if (this.#canvasEl !== this.viewport.zoomedEl) {
      this.viewport.zoomedEl = this.#canvasEl;
      // Any SVG surface this replaces took its hovered item with it.
      this.actions.svgHover = undefined;
      this.setUpCanvasSurface();
    }
    const bounds = this.viewport.effectiveZoomBounds;
    this.viewport.zoomBehavior?.scaleExtent([bounds.min, bounds.max]);
    if (!paintUpdate && this.canvasScene) {
      for (const [property, map, flag] of [
        ['selectedNodeIds', this.#canvasNodesById, 'selected'],
        ['selectedEdgeIds', this.#canvasLinksById, 'selected'],
        ['dimmedNodeIds', this.#canvasNodesById, 'dimmed'],
        ['dimmedEdgeIds', this.#canvasLinksById, 'dimmed'],
      ] as const) {
        if (!changed.has(property)) continue;
        const before = identitySet((changed.get(property) as readonly string[] | undefined) ?? []);
        const after = identitySet(this.host[property]);
        for (const id of before) { const item = map.get(id); if (item) item[flag] = after.has(id); }
        for (const id of after) { const item = map.get(id); if (item) item[flag] = true; }
      }
      if (changed.has('selectedNodeIds')) {
        const { nodeLabels } = this.canvasScene;
        this.#canvasLabelNodes.forEach((node, i) => {
          nodeLabels[i]!.selected = this.#canvasNodesById.get(node.id)?.selected === true;
        });
        this.#labelGridDirty = true;
      }
      if (changed.has('focusNodeId')) {
        const node = this.host.focusNodeId == null ? undefined : this.scene.simNodeById.get(this.host.focusNodeId);
        this.canvasScene.focusHalo = node ? { x: node.x ?? 0, y: node.y ?? 0, r: this.scene.nodeRadius(node) + FOCUS_HALO_PADDING } : undefined;
      }
      this.#bitmapCache.invalidate();
      this.scheduleCanvasDraw();
    } else this.markCanvasDirty();
  }

  render(
    limitNotices: TemplateResult,
    hostOwnsGraphSemantics: boolean,
    graphLiveText: string,
  ): TemplateResult {
    const index = this.scene.normalizedGraphItem();
    const identity = this.scene.graphItemIdentity(index);
    const node = identity?.kind === 'node' ? this.scene.simNodes[index] : undefined;
    const link = identity?.kind === 'link'
      ? this.scene.navigableLinks()[index - this.scene.linkIndexBase()]
      : undefined;
    const community = identity?.kind === 'community'
      ? this.scene.visibleCommunities()[index - this.scene.communityIndexBase()]
      : undefined;
    const activate = (event: MouseEvent | KeyboardEvent) => {
      if (node) this.actions.onNodeClick(node, event);
      else if (link) this.actions.onLinkClick(link, event);
      else if (community) this.actions.onCommunityClick(community.community);
    };
    return html`<div part="base"
        ><canvas
          part="canvas"
          role=${hostOwnsGraphSemantics ? nothing : 'group'}
          aria-label=${hostOwnsGraphSemantics
            ? nothing
            : this.host.label
              ?? this.host.accessibleLabel
              ?? this.messages.localize('graphDiagram', undefined, {
                nodeCount: getPlainNumberFormat(this.messages.locale()).format(
                  this.scene.simNodes.length,
                ),
                linkCount: getPlainNumberFormat(this.messages.locale()).format(
                  this.scene.simLinks.length,
                ),
              })}
          tabindex=${this.scene.graphItemCount() ? '-1' : '0'}
        ></canvas
        ><div part="tooltip" hidden></div
        >${limitNotices}<div part="live-region" class="sr-only" aria-hidden="true"
          >${graphLiveText
          || (this.scene.normalizedGraphItem() >= 0
            ? this.scene.graphItemAnnouncement(this.scene.normalizedGraphItem())
            : '')}</div
        >${this.scene.renderDataList()}<div
          part="cursor-items"
          class="sr-only"
          role="list"
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === 'Escape') this.actions.clearSelection();
          }}
          @focusout=${() => this.scheduleCanvasDraw()}
          >${identity
            ? html`<div role="listitem" aria-posinset=${index + 1} aria-setsize=${this.scene.graphItemCount()}
              ><!-- hit-area-exempt: offscreen virtual cursor; the canvas owns pointer hit targets. --><button
                part="cursor-item"
                type="button"
                tabindex="0"
                aria-label=${node
                  ? this.scene.nodeAccessibleText(node)
                  : link
                    ? this.scene.linkAccessibleText(link)
                    : this.scene.graphItemText(index)}
                aria-pressed=${identity.kind !== 'community' && this.host.selectionMode !== 'none'
                  ? String(this.scene.isSelected(identity.kind, identity.id))
                  : nothing}
                aria-current=${identity.kind !== 'community' ? this.scene.paintedCurrent(identity.kind, identity.id) : nothing}
                @focus=${() => {
                  this.actions.onGraphItemFocus(index);
                  this.scheduleCanvasDraw();
                }}
                @keydown=${(event: KeyboardEvent) => this.actions.onGraphKeyDown(event, index, activate)}
                @click=${activate}
              ></button
            ></div>`
            : nothing}</div
      ></div>`;
  }
}
