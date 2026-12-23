import { OwnedFrame } from '../../../internal/owned-timer.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { parseCssTimeToken } from '../../../internal/css-motion-time.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import type { D3AnyModules, D3ZoomBehavior, D3ZoomTransform } from './graph-loader.js';
import type { CanvasCamera } from './graph-canvas.js';
import { extent, finiteRange } from '../../../internal/numbers.js';
import type { GraphHost, GraphMessages } from './graph-host.js';

export interface Positioned2dNode {
  readonly id: string;
  readonly x?: number;
  readonly y?: number;
}

export interface Fit2dScene {
  readonly simNodes: readonly Positioned2dNode[];
  nodeRadius(node: Positioned2dNode): number;
  visibleCommunityHulls(): readonly (readonly { readonly x: number; readonly y: number }[])[];
  readonly hullPadding: number;
}

type BrowserWindow = Window & typeof globalThis;

interface ViewportOptions {
  minZoom(): number;
  maxZoom(): number;
  loading(): boolean;
  containerSize(): { width: number; height: number } | null;
  resize(width: number, height: number): void;
  canvasElement(): HTMLCanvasElement | undefined;
  markCanvasDirty(): void;
}

/** Camera, zoom gestures and measured drawing space shared by the 2D surfaces. */
export class GraphViewport {
  constructor(
    private readonly host: GraphHost,
    private readonly messages: GraphMessages,
    private readonly options: ViewportOptions,
  ) {}

  deferredCamera?: (ready: boolean) => void;

  finishDeferredCamera(ready: boolean): void {
    const resume = this.deferredCamera;
    this.deferredCamera = undefined;
    if (resume) {
      this.syncHostResizeObserver();
      resume(ready);
    }
  }

  cameraNeedsLayout(): boolean {
    return !this.host.hasUpdated || this.options.loading() || !this.host.clientWidth || !this.host.clientHeight;
  }

  resumeMeasuredCamera(): void {
    if (this.deferredCamera && !this.cameraNeedsLayout()) this.finishDeferredCamera(true);
  }
  d3?: D3AnyModules;
  /** The `<svg>` (or, in `renderer="canvas"` mode, the `<canvas>`) currently wired up with d3-zoom
   *  (guards a one-time bind per element). */
  zoomedEl?: SVGSVGElement | HTMLCanvasElement;
  /** The live zoom behavior, kept so minZoom/maxZoom changes can retune its
   *  scaleExtent in place (see applyInteractions()) instead of requiring the
   *  `<svg>` to be rebound. */
  zoomBehavior?: D3ZoomBehavior<
    SVGSVGElement | HTMLCanvasElement,
    unknown
  >;
  /** The host has one size observer shared by canvas backing-store sizing and container fit. */
  hostResizeObserver?: ResizeObserver;
  /** Reuse an observer only while its owning document is current. */
  #hostResizeObserverDocument?: Document;
  /** Visibility gates canvas painting without scheduling a template update. */
  visible = true;
  canvasCamera: CanvasCamera = { k: 1, x: 0, y: 0 };
  /** A new tween or a user pan or zoom cancels the active focusNode or fit frame. */
  private cameraTweenId?: number;
  #cameraTweenFrameOwner?: BrowserWindow;
  #cameraTweenGeneration = 0;
  /** Canceling a frame must also settle the caller’s promise with false. */
  #cameraTweenResolve?: (arrived: boolean) => void;
  /** Zoom start/end fire synchronously on each tween frame. Suppress hover for the entire
   * tween. */
  isCameraTweening = false;
  /** One pending notification per frame, even when both pan and layout are active. */
  readonly viewportChangeFrame = new OwnedFrame(this.host);

  get ownerWindow(): BrowserWindow | undefined {
    return (
      (this.host.ownerDocument.defaultView as BrowserWindow | null) ?? undefined
    );
  }

  computedStyle(): CSSStyleDeclaration {
    const view = this.ownerWindow;
    return view ? view.getComputedStyle(this.host) : this.host.style;
  }

  /** Coalesce pan, zoom and simulation changes into a single signal with the latest transform. */
  scheduleViewportChange(): void {
    if (this.host.view !== '2d') return;
    if (this.viewportChangeFrame.pending) return;
    this.viewportChangeFrame.schedule(() => {
      const transform =
        this.host.renderer === 'canvas' || !this.d3 || !this.zoomedEl
          ? this.canvasCamera
          : this.d3.zoomTransform(this.zoomedEl);
      this.messages.emit('lr-viewport-change', {
        zoom: transform.k,
        x: transform.x,
        y: transform.y,
      });
    });
  }

  /** A `width`/`height` input in pixels: a number as given, a CSS length resolved against this
   *  element, `NaN` (the caller's fallback) for anything unresolvable. */
  #lengthInPixels(value: number | string): number {
    return typeof value === 'string'
      ? (resolveCssTokenLength(value, { host: this.host }) ?? Number.NaN)
      : value;
  }
  get #requestedWidth(): number {
    return finiteRange(this.#lengthInPixels(this.host.width), 800, 1);
  }
  get #requestedHeight(): number {
    return finiteRange(this.#lengthInPixels(this.host.height), 600, 1);
  }

  /** Keep the numeric fallback until the host has a usable box. Invalid dimensions would
   * otherwise poison force centering, the SVG viewBox and canvas transforms. */
  get safeWidth(): number {
    const requested = this.#requestedWidth;
    const measured = this.host.fitTo === 'container' && this.options.containerSize();
    return measured ? finiteRange(measured.width, requested, 1) : requested;
  }
  get safeHeight(): number {
    const requested = this.#requestedHeight;
    const measured = this.host.fitTo === 'container' && this.options.containerSize();
    return measured ? finiteRange(measured.height, requested, 1) : requested;
  }

  /**
   * Round away subpixel jitter and keep the last usable size across hidden or detached zero
   * boxes.
   */
  #recordContainerSize(width: number, height: number): boolean {
    const w = Math.round(finiteRange(width, 0, 0));
    const h = Math.round(finiteRange(height, 0, 0));
    if (w <= 0 || h <= 0) return false;
    if (this.options.containerSize()?.width === w && this.options.containerSize()?.height === h)
      return false;
    this.options.resize(w, h);
    return true;
  }

  /** Measure the unpadded host before first paint. Subsequent content-box reports exclude any
   * padding the caller added. */
  measureHostBox(): boolean {
    // Avoid flushing layout on detached hosts whose clientWidth can only be zero.
    if (!this.host.isConnected) return false;
    // Size before reading. Otherwise the first box uses the CSS fallback height and suppresses
    // a correct synchronous measurement.
    this.syncRequestedHeightVar();
    return this.#recordContainerSize(this.host.clientWidth, this.host.clientHeight);
  }

  /** Use the requested height beneath the author-facing reservation. Feeding measured
   * safeHeight back into host sizing would create a resize loop. */
  syncRequestedHeightVar(): void {
    this.#resolvedSize = this.#relativeSizeKey();
    this.host.style.setProperty(
      '--_lr-graph-requested-height',
      `${this.#requestedHeight}px`
    );
  }

  /** The pixel size a string `width`/`height` last resolved to; empty while both are numbers. */
  #resolvedSize = '';
  #relativeSizeKey(): string {
    return typeof this.host.width === 'string' || typeof this.host.height === 'string'
      ? `${this.#requestedWidth}|${this.#requestedHeight}` : '';
  }

  /** `em`, `rem`, viewport and `var()` sizes resolve against the cascade, which a reparent, an
   *  adoption or a theme change replaces without a property change. Re-enters the ordinary
   *  `height` update only when the pixel size really moved. */
  refreshRelativeSize(): void {
    if (this.host.isConnected && this.#relativeSizeKey() !== this.#resolvedSize) this.host.requestUpdate('height', undefined);
  }

  /** Stable ascending zoom domain used by d3 and every imperative camera clamp. */
  get effectiveZoomBounds(): Readonly<{ min: number; max: number }> {
    const min = this.options.minZoom();
    const max = this.options.maxZoom();
    return Object.freeze({ min: Math.min(min, max), max: Math.max(min, max) });
  }

  /** The leading `<time>` of the motion token, in either CSS unit (`180ms ease-out`, `0.3s`). */
  private cameraTransitionMs(): number {
    const parsed = parseCssTimeToken(
      this.computedStyle().getPropertyValue('--lr-transition-base')
    )?.ms;
    return parsed !== undefined && parsed >= 0 ? parsed : 180;
  }

  cancelCameraTween(): void {
    this.#cameraTweenGeneration += 1;
    if (this.cameraTweenId != null) {
      try {
        this.#cameraTweenFrameOwner?.cancelAnimationFrame(this.cameraTweenId);
      } catch {
        // Ignore cancellation errors if the previous window was torn down.
      }
      this.cameraTweenId = undefined;
      this.#cameraTweenFrameOwner = undefined;
    }
    this.isCameraTweening = false;
    const resolve = this.#cameraTweenResolve;
    if (resolve) {
      this.#cameraTweenResolve = undefined;
      resolve(false);
    }
  }

  /** A programmatic transform fires start/zoom/end synchronously. Its start must not cancel the
   * tween that issued it. */
  #isApplyingZoomTransform = false;

  #applyZoomTransform(transform: D3ZoomTransform): void {
    if (!this.d3 || !this.zoomedEl || !this.zoomBehavior) return;
    this.#isApplyingZoomTransform = true;
    try {
      this.zoomBehavior.transform(this.d3.select(this.zoomedEl), transform);
    } finally {
      this.#isApplyingZoomTransform = false;
    }
  }

  /** A d3-zoom behavior with the current zoom bounds and the shared panning guards. */
  createZoom<E extends Element>(onZoom: (transform: D3ZoomTransform) => void): D3ZoomBehavior<E, unknown> {
    const bounds = this.effectiveZoomBounds;
    return this.d3!
      .zoom<E, unknown>()
      .scaleExtent([bounds.min, bounds.max])
      .on('start', () => {
        if (this.#isApplyingZoomTransform) return;
        this.isPanning = true;
        this.cancelCameraTween();
      })
      .on('zoom', (event) => onZoom(event.transform))
      .on('end', () => {
        this.isPanning = false;
      });
  }

  /** Write through d3 so the next pan starts from the displayed transform. Recompute the target
   * every frame to follow moving nodes. Reduced motion jumps to the target. An interruption
   * settles the superseded call with false. */
  tweenCamera(computeTarget: () => D3ZoomTransform | null): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.d3 || !this.zoomedEl || !this.zoomBehavior) {
        resolve(false);
        return;
      }
      this.cancelCameraTween();
      const generation = ++this.#cameraTweenGeneration;
      this.#cameraTweenResolve = resolve;
      this.isCameraTweening = true;
      const ownerDoc = this.host.ownerDocument;
      const frameOwner = ownerDoc.defaultView as BrowserWindow | null;
      if (!frameOwner || !this.host.isConnected) {
        this.isCameraTweening = false;
        this.#cameraTweenResolve = undefined;
        resolve(false);
        return;
      }
      if (prefersReducedMotion(this.host)) {
        const target = computeTarget();
        this.isCameraTweening = false;
        this.#cameraTweenResolve = undefined;
        if (target) this.#applyZoomTransform(target);
        resolve(target !== null);
        return;
      }
      const current = this.d3.zoomTransform(this.zoomedEl);
      const duration = this.cameraTransitionMs();
      const start = frameOwner.performance.now();
      const startK = current.k as number;
      const startX = current.x as number;
      const startY = current.y as number;
      const scheduleStep = (): void => {
        try {
          this.#cameraTweenFrameOwner = frameOwner;
          this.cameraTweenId = frameOwner.requestAnimationFrame(step);
        } catch {
          this.cancelCameraTween();
        }
      };
      const step = (now: number): void => {
        if (generation !== this.#cameraTweenGeneration || this.#cameraTweenResolve !== resolve) return;
        if (!this.host.isConnected || this.host.ownerDocument !== ownerDoc || this.ownerWindow !== frameOwner) {
          this.cancelCameraTween();
          return;
        }
        // A frame timestamp is the frame's start, which can precede the moment the tween began.
        const t = !prefersReducedMotion(this.host) && duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
        const target = this.zoomedEl?.isConnected ? computeTarget() : null;
        // The framed content can disappear mid-tween (every node removed): settle, don't throw.
        if (!target) { this.cancelCameraTween(); return; }
        const targetK = target.k as number;
        const targetX = target.x as number;
        const targetY = target.y as number;
        this.#applyZoomTransform(
          this.d3!.zoomIdentity.translate(
            startX + (targetX - startX) * t,
            startY + (targetY - startY) * t
          ).scale(startK + (targetK - startK) * t)
        );
        if (t < 1) {
          scheduleStep();
        } else {
          this.cameraTweenId = undefined;
          this.#cameraTweenFrameOwner = undefined;
          this.isCameraTweening = false;
          this.#cameraTweenResolve = undefined;
          resolve(true);
        }
      };
      // Check frame owner, document and generation to settle promises across adoption,
      // disconnection and detached realms.
      scheduleStep();
    });
  }

  stopObservingSize(): void {
    this.hostResizeObserver?.disconnect();
    this.hostResizeObserver = undefined;
    this.#hostResizeObserverDocument = undefined;
  }

  syncHostResizeObserver(): void {
    if (this.host.view !== '2d' || (this.host.renderer !== 'canvas' && this.host.fitTo !== 'container' && !this.deferredCamera)) {
      this.stopObservingSize();
      return;
    }
    // Keep the existing measurement when a renderer switch still needs the observer.
    if (
      this.hostResizeObserver &&
      this.#hostResizeObserverDocument === this.host.ownerDocument
    )
      return;
    this.watchHostResize();
  }

  /** Enter through syncHostResizeObserver to reuse an existing observer when possible. */
  private watchHostResize(): void {
    // A renderer round trip or adoption must never leave two observers on the host.
    this.hostResizeObserver?.disconnect();
    const ResizeObserverCtor = this.ownerWindow?.ResizeObserver;
    if (!ResizeObserverCtor) {
      this.hostResizeObserver = undefined;
      this.#hostResizeObserverDocument = undefined;
      return;
    }
    this.hostResizeObserver = new ResizeObserverCtor((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (this.host.fitTo === 'container' && box)
        this.#recordContainerSize(box.width, box.height);
      // Container fit can arm this observer before d3 has loaded or in SVG mode. Invalidate
      // only an existing canvas. Surface setup schedules the first paint.
      if (this.host.renderer === 'canvas' && this.options.canvasElement()) this.options.markCanvasDirty();
      // An empty graph lacks a zoom surface. Deferred camera requests must still resolve false
      // once measurable.
      this.resumeMeasuredCamera();
    });
    this.#hostResizeObserverDocument = this.host.ownerDocument;
    this.hostResizeObserver.observe(this.host);
  }

  /** Suppress hover during node drag, including drags outside the node. */
  isDragging = false;
  /** Same purpose as `isDragging`, for d3-zoom pan/zoom gestures (tracked from `applyInteractions()`'s
   *  zoom `.on('start')`/`.on('end')` handlers). */
  isPanning = false;

  nodePosition2d(simNodes: readonly Positioned2dNode[], id: string): { x: number; y: number } | undefined {
    const node = simNodes.find((candidate) => candidate.id === id);
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return undefined;
    return { x: node.x!, y: node.y! };
  }

  nodeScreenPosition2d(simNodes: readonly Positioned2dNode[], id: string): { x: number; y: number } | undefined {
    const position = this.nodePosition2d(simNodes, id);
    if (!position || !this.zoomedEl || !this.d3) return undefined;
    const hostRect = this.host.getBoundingClientRect();
    const rect = this.zoomedEl.getBoundingClientRect();
    const camera = this.d3.zoomTransform(this.zoomedEl);
    const x = position.x * camera.k + camera.x;
    const y = position.y * camera.k + camera.y;
    if ('getScreenCTM' in this.zoomedEl) {
      const matrix = this.zoomedEl.getScreenCTM();
      if (!matrix) return undefined;
      return {
        x: matrix.a * x + matrix.c * y + matrix.e - hostRect.left,
        y: matrix.b * x + matrix.d * y + matrix.f - hostRect.top,
      };
    }
    const scale = layoutScale(this.zoomedEl);
    return {
      x: rect.left - hostRect.left + x * scale.x,
      y: rect.top - hostRect.top + y * scale.y,
    };
  }

  async focusNode2d(options: {
    readonly id: string;
    readonly zoom?: number | undefined;
    readonly loadFailed: boolean;
    readonly currentSource: () => boolean;
    readonly findNode: () => Positioned2dNode | undefined;
    readonly isSameNode: (node: Positioned2dNode) => boolean;
    readonly onArrived: (node: Positioned2dNode) => void;
  }): Promise<boolean> {
    this.finishDeferredCamera(false);
    if (!options.loadFailed && (!this.host.hasUpdated || this.host.isConnected) && this.cameraNeedsLayout()) {
      const ready = await new Promise<boolean>((resolve) => {
        this.deferredCamera = resolve;
        if (this.host.isConnected) this.syncHostResizeObserver();
      });
      if (!ready || !options.currentSource() || this.host.view !== '2d' || !this.host.isConnected) return false;
    }
    const node = options.findNode();
    if (!node || !this.d3 || !this.zoomedEl || !this.zoomBehavior) return false;
    const current = this.d3.zoomTransform(this.zoomedEl);
    const bounds = this.effectiveZoomBounds;
    const k = finiteRange(
      options.zoom ?? (current.k as number),
      current.k as number,
      bounds.min,
      bounds.max,
    );
    const arrived = await this.tweenCamera(() =>
      !options.isSameNode(node)
        ? null
        : this.d3!.zoomIdentity.translate(
          this.safeWidth / 2 - k * (node.x ?? 0),
          this.safeHeight / 2 - k * (node.y ?? 0),
        ).scale(k),
    );
    if (arrived && options.currentSource()) options.onArrived(node);
    return arrived && options.currentSource();
  }

  /** Detaches d3-zoom listeners cleanly on disconnect so the element and simulation are GC-able. */
  detachZoom(): void {
    if (this.zoomedEl && this.d3) {
      const selection = this.d3.select(this.zoomedEl) as unknown as {
        on?(type: string, listener: null): unknown;
      };
      selection.on?.('.zoom', null);
    }
    this.zoomedEl = undefined;
    this.zoomBehavior = undefined;
  }

  /** Synchronously fits the 2D camera to `scene` bounds (used by initial `layout="preset"`). */
  fitImmediate2d(scene: Fit2dScene, padding = 24): boolean {
    if (!this.d3 || !this.zoomedEl || !this.zoomBehavior || !scene.simNodes.length) return false;
    const safePadding = finiteRange(padding, 24, 0);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < scene.simNodes.length; i++) {
      const n = scene.simNodes[i]!;
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      const r = scene.nodeRadius(n);
      if (x - r < minX) minX = x - r;
      if (y - r < minY) minY = y - r;
      if (x + r > maxX) maxX = x + r;
      if (y + r > maxY) maxY = y + r;
    }
    const hullPadding = scene.hullPadding;
    for (const hull of scene.visibleCommunityHulls()) {
      for (const p of hull) {
        if (p.x - hullPadding < minX) minX = p.x - hullPadding;
        if (p.y - hullPadding < minY) minY = p.y - hullPadding;
        if (p.x + hullPadding > maxX) maxX = p.x + hullPadding;
        if (p.y + hullPadding > maxY) maxY = p.y + hullPadding;
      }
    }
    if (minX > maxX) return false;
    const transform = fitTransform(
      { minX, minY, maxX, maxY },
      { width: this.safeWidth, height: this.safeHeight },
      safePadding,
      this.effectiveZoomBounds,
    );
    this.#applyZoomTransform(
      this.d3.zoomIdentity.translate(transform.x, transform.y).scale(transform.zoom),
    );
    return true;
  }

  fit2d(options: {
    readonly padding?: number | undefined;
    readonly loadFailed: boolean;
    readonly scene: Fit2dScene;
    readonly retry: () => void;
  }): void {
    this.finishDeferredCamera(false);
    if (!options.loadFailed && (!this.host.hasUpdated || this.host.isConnected) && this.cameraNeedsLayout()) {
      this.deferredCamera = (ready) => { if (ready) options.retry(); };
      if (this.host.isConnected) this.syncHostResizeObserver();
      return;
    }
    if (!this.d3 || !this.zoomedEl || !this.zoomBehavior || !options.scene.simNodes.length) return;
    const padding = finiteRange(options.padding ?? 24, 24, 0);
    void this.tweenCamera(() => {
      const fitPoints: Array<{ x: number; y: number }> = [];
      for (const n of options.scene.simNodes) {
        const r = options.scene.nodeRadius(n);
        fitPoints.push({ x: (n.x ?? 0) - r, y: (n.y ?? 0) - r });
        fitPoints.push({ x: (n.x ?? 0) + r, y: (n.y ?? 0) + r });
      }
      const hullPadding = options.scene.hullPadding;
      for (const hull of options.scene.visibleCommunityHulls()) {
        for (const p of hull) {
          fitPoints.push({ x: p.x - hullPadding, y: p.y - hullPadding });
          fitPoints.push({ x: p.x + hullPadding, y: p.y + hullPadding });
        }
      }
      const box = extent(fitPoints, (point) => point.x, (point) => point.y);
      if (!box) return null;
      const { minX, maxX, minY, maxY } = box;
      const transform = fitTransform(
        { minX, minY, maxX, maxY },
        { width: this.safeWidth, height: this.safeHeight },
        padding,
        this.effectiveZoomBounds,
      );
      return this.d3!.zoomIdentity.translate(transform.x, transform.y).scale(transform.zoom);
    });
  }
}
