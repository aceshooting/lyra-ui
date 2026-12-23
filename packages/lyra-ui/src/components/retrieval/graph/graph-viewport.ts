import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteRange } from '../../../internal/numbers.js';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';
import type { CanvasCamera } from './graph-canvas.js';
import type { BrowserWindow, GraphHost, GraphMessages, GraphViewportCore } from './graph-host.js';
import type { Camera2dOptions, Graph2dCamera } from './graph-2d-camera.js';

interface ViewportOptions extends Camera2dOptions {
  containerSize(): { width: number; height: number } | null;
  resize(width: number, height: number): void;
  canvasElement(): HTMLCanvasElement | undefined;
  markCanvasDirty(): void;
}

const IDLE_FRAME = Object.freeze({ pending: false, cancel(): void {} });
const VIEWPORT_OWN_KEYS: ReadonlySet<PropertyKey> = new Set([
  'ownerWindow',
  'computedStyle',
  'safeWidth',
  'safeHeight',
  'measureHostBox',
  'syncRequestedHeightVar',
  'refreshRelativeSize',
  'stopObservingSize',
  'syncHostResizeObserver',
  'watchHostResize',
  'hostResizeObserver',
  'visible',
  'attach2d',
  'when2dReady',
  'camera2dOptions',
]);
const VIEWPORT_FALLBACK_METHODS: ReadonlySet<PropertyKey> = new Set([
  'resumeMeasuredCamera',
  'scheduleViewportChange',
  'cancelCameraTween',
  'detachZoom',
  'fit2d',
  'fitImmediate2d',
  'nodePosition2d',
  'nodeScreenPosition2d',
]);

// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export interface GraphViewport extends Omit<Graph2dCamera, 'focusNode2d'> {
  focusNode2d: Graph2dCamera['focusNode2d'];
}

/** Shared drawing-space measurement and resize observation, with lazy 2D camera/zoom delegation. */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export class GraphViewport implements GraphViewportCore {
  #camera2d?: Graph2dCamera;
  #applyOverrides!: (runtime: Graph2dCamera) => void;
  #queuedCamera?: (ready: boolean) => void;
  hostResizeObserver?: ResizeObserver;
  #hostResizeObserverDocument?: Document;
  visible = true;
  #resolvedSize = '';
  readonly viewportChangeFrame = IDLE_FRAME as unknown as Graph2dCamera['viewportChangeFrame'];
  canvasCamera: CanvasCamera = { k: 1, x: 0, y: 0 };
  isDragging = false;
  isPanning = false;
  isCameraTweening = false;

  constructor(
    private readonly host: GraphHost,
    readonly messages: GraphMessages,
    private readonly options: ViewportOptions,
  ) {
    const { proxy, applyPendingOverrides } = createLazySurfaceProxy<GraphViewport, Graph2dCamera>(
      this,
      () => this.#camera2d,
      VIEWPORT_OWN_KEYS,
      VIEWPORT_FALLBACK_METHODS,
    );
    this.#applyOverrides = applyPendingOverrides;
    return proxy;
  }

  camera2dOptions(): Camera2dOptions {
    return this.options;
  }

  attach2d(camera: Graph2dCamera): void {
    if (this.#camera2d) return;
    this.#applyOverrides(camera);
    this.#camera2d = camera;
    this.#finishQueuedCamera(true);
  }

  /**
   * Holds the latest camera request made before the 2D camera has loaded, including one made
   * before the graph is connected. A newer request, a disconnect, a failed load or a switch to
   * another view settles it with `false`.
   */
  when2dReady(): Promise<boolean> {
    if (this.#camera2d) return Promise.resolve(true);
    this.#finishQueuedCamera(false);
    return new Promise((resolve) => { this.#queuedCamera = resolve; });
  }

  /** Stands in until the 2D camera attaches; its own method takes over from then on. */
  finishDeferredCamera(ready: boolean): void {
    this.#finishQueuedCamera(ready);
  }

  #finishQueuedCamera(ready: boolean): void {
    const resume = this.#queuedCamera;
    this.#queuedCamera = undefined;
    resume?.(ready);
  }

  get ownerWindow(): BrowserWindow | undefined {
    return (
      (this.host.ownerDocument.defaultView as BrowserWindow | null) ?? undefined
    );
  }

  computedStyle(): CSSStyleDeclaration {
    const view = this.ownerWindow;
    return view ? view.getComputedStyle(this.host) : this.host.style;
  }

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

  #recordContainerSize(width: number, height: number): boolean {
    const w = Math.round(finiteRange(width, 0, 0));
    const h = Math.round(finiteRange(height, 0, 0));
    if (w <= 0 || h <= 0) return false;
    if (this.options.containerSize()?.width === w && this.options.containerSize()?.height === h)
      return false;
    this.options.resize(w, h);
    return true;
  }

  measureHostBox(): boolean {
    if (!this.host.isConnected) return false;
    this.syncRequestedHeightVar();
    return this.#recordContainerSize(this.host.clientWidth, this.host.clientHeight);
  }

  syncRequestedHeightVar(): void {
    this.#resolvedSize = this.#relativeSizeKey();
    this.host.style.setProperty(
      '--_lr-graph-requested-height',
      `${this.#requestedHeight}px`
    );
  }

  #relativeSizeKey(): string {
    return typeof this.host.width === 'string' || typeof this.host.height === 'string'
      ? `${this.#requestedWidth}|${this.#requestedHeight}` : '';
  }

  refreshRelativeSize(): void {
    if (this.host.isConnected && this.#relativeSizeKey() !== this.#resolvedSize) this.host.requestUpdate('height', undefined);
  }

  stopObservingSize(): void {
    this.hostResizeObserver?.disconnect();
    this.hostResizeObserver = undefined;
    this.#hostResizeObserverDocument = undefined;
  }

  syncHostResizeObserver(): void {
    if (this.host.view !== '2d' || (this.host.renderer !== 'canvas' && this.host.fitTo !== 'container' && !this.#camera2d?.deferredCamera)) {
      this.stopObservingSize();
      return;
    }
    if (
      this.hostResizeObserver &&
      this.#hostResizeObserverDocument === this.host.ownerDocument
    )
      return;
    this.watchHostResize();
  }

  watchHostResize(): void {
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
      if (this.host.renderer === 'canvas' && this.options.canvasElement()) this.options.markCanvasDirty();
      this.#camera2d?.resumeMeasuredCamera();
    });
    this.#hostResizeObserverDocument = this.host.ownerDocument;
    this.hostResizeObserver.observe(this.host);
  }
}
