import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { afterFrameOrHidden } from '../../../internal/owner-animation-frame.js';
import type { NavigationIntent } from '../../../internal/navigation-intent.js';
import { tag } from '../../../internal/prefix.js';
import { resolveBoundedCanvasAllocation, type BoundedCanvasAllocation } from '../../../internal/canvas.js';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { isPdfRenderCancellation } from '../../../internal/resource-loader.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { boundedPdfTextLayerSource } from './pdf-text-layer-source.js';
import type { PdfDocumentApi, PdfJsApi, PdfPageApi, PdfViewportApi } from './pdf-loader.js';
import { PdfPageRefs } from './pdf-page-refs.js';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
/** Quiet period without visible-range progress after which a page-mount wait gives up. */
const PAGE_MOUNT_IDLE_MS = 500;
/** Absolute ceiling for a page-mount wait, however long the scroll keeps progressing. */
const PAGE_MOUNT_MAX_MS = 10000;
// Canvas backing-store ceilings (iOS Safari's per-canvas area); bigger pages render at lower resolution.
const MAX_PDF_CANVAS_PIXELS = 16_777_216;
const MAX_PDF_CANVAS_DIMENSION = 16_384;
const DEFAULT_THUMBNAIL_WIDTH = 96;
const MAX_THUMBNAIL_WIDTH = 2048;
/** @internal Maximum page canvases allowed to retain a live GPU/RAM bitmap backing store at once. */
export const MAX_RENDERED_PDF_CANVASES = 12;

/** Clamps a candidate zoom multiplier to `[MIN_ZOOM, MAX_ZOOM]`, defaulting non-finite/`NaN` input
 *  to `1` (100%) rather than letting it reach the PDF.js viewport scale unsanitized. */
function clampZoom(value: number): number {
  return finiteRange(value, 1, MIN_ZOOM, MAX_ZOOM);
}

/** PDF.js lays the text out on the unrotated page. These turn that box around its centre and bring its
 *  top edge back to the canvas's. */
const TEXT_LAYER_TURNS: Readonly<Record<number, string>> = {
  90: 'translateY(-50%) rotate(90deg) translateX(50%)',
  180: 'rotate(180deg)',
  270: 'translateY(-50%) rotate(270deg) translateX(-50%)',
};

/** The size of the unrotated page and its turn, whether or not PDF.js sizes the layer itself later. */
function placeTextLayer(layer: HTMLElement, viewport: PdfViewportApi): void {
  const turn = (((viewport.rotation ?? 0) % 360) + 360) % 360;
  const sideways = turn % 180 !== 0;
  layer.style.width = `${sideways ? viewport.height : viewport.width}px`;
  layer.style.height = `${sideways ? viewport.width : viewport.height}px`;
  layer.style.transform = TEXT_LAYER_TURNS[turn] ?? '';
}

/** devicePixelRatio-aware backing store for a page/thumbnail viewport, within the canvas ceilings. */
function sizeCanvas(
  canvas: HTMLCanvasElement,
  viewport: { width: number; height: number },
): Readonly<BoundedCanvasAllocation> {
  const allocation = resolveBoundedCanvasAllocation({
    cssWidth: viewport.width,
    cssHeight: viewport.height,
    desiredScale: canvas.ownerDocument.defaultView?.devicePixelRatio || 1,
    maxDimension: MAX_PDF_CANVAS_DIMENSION,
    maxPixels: MAX_PDF_CANVAS_PIXELS,
  });
  canvas.width = allocation.pixelWidth;
  canvas.height = allocation.pixelHeight;
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  return allocation;
}

/** Drops a retired page canvas's bitmap now: engines with a per-process canvas memory ceiling
 *  (WebKit) otherwise keep up to 64 MiB per page pinned until the element is collected. */
function releaseCanvasBackingStore(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function virtualListScrollContainer(host: HTMLElement): HTMLElement | null {
  return (
    (host.shadowRoot?.querySelector(tag('virtual-list'))?.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null) ?? null
  );
}

export type PdfLoadState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; doc: PdfDocumentApi; pageCount: number }
  | { kind: 'error'; message: () => string };

/** Shared mounted surfaces. A loaded document can still be on screen after a source write,
 *  but only the current document can answer new queries. */
export interface PdfPages {
  readonly loadState: PdfLoadState;
  currentDocument(): Extract<PdfLoadState, { kind: 'ready' }> | undefined;
  locale(): string;
  /** Orders the page property, methods, controls, jumps, searches and the reader's scrolling. */
  readonly navigation: NavigationIntent<Extract<PdfLoadState, { kind: 'ready' }>>;
  /** Shows a page for a jump or a search; resolves whether it mounted. */
  showPage(page: number): Promise<boolean>;
  readonly canvases: Map<number, HTMLCanvasElement>;
  readonly layers: Map<number, HTMLElement>;
  /** See `PdfPageRenderer.textPending()`. */
  textPending(page: number): boolean;
  /** How long a jump may wait for its target. */
  jumpTimeout(): number;
  /** See `PdfPageRenderer.heightsSettled()`. */
  heightsSettled(): Promise<void>;
}

interface PageLayers {
  resizeHighlights(page: number, viewport: PdfViewportApi): void;
  releaseHighlights(page: number): void;
  invalidateTextLayer(page: number): void;
  prepareTextRuntime?(): Promise<void>;
  textLayerReady(page: number): void;
}

interface PageRenderHooks {
  loadLibrary(): Promise<PdfJsApi | null>;
  prepareAnnotations(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi, viewport: PdfViewportApi): void;
  cancelDrawing(pageNumber: number): void;
  releaseAnnotations(pageNumber: number): void;
  hasNativeFields(pageNumber: number): boolean;
  onRenderError(error: unknown): void;
  pageFailedText(pageNumber: number): string;
  announcePageFailure(pageNumber: number): void;
  isScrollDrivenPage(): boolean;
}

/** Owns pending paints, backing stores and the fit observer for the virtualized page list. */
export class PdfPageRenderer {
  /** Mounted pages that still have their estimated size. */
  readonly #sizing = new Set<Promise<unknown>>();
  /** Counts pages that got their real size. */
  #sized = 0;
  /** The render whose text each page waits for. */
  readonly #pendingText = new Map<number, number>();
  readonly #renderedPages = new WeakMap<HTMLCanvasElement, PdfPageApi>();
  readonly #renderedCanvasPages = new Map<number, HTMLCanvasElement>();
  readonly #evictedPages = new Set<number>();
  readonly #fitFrame: OwnedFrame;
  readonly #visibilityFrame: OwnedFrame;
  #visibleStart = 1;
  #visibleEnd = 1;
  #fitObserver?: ResizeObserver;
  #fitViewport?: HTMLElement | null;
  fittedZoom?: number;
  readonly #tasks = new Map<number, { cancel(): void }>();
  private readonly versions = new Map<number, number>();
  #generation = 0;
  readonly #textLayers = new Map<number, { cancel(): void }>();
  private readonly fallbacks = new Map<number, HTMLElement>();
  /** Page numbers whose current-document failure has already been announced. */
  readonly failures = new Set<number>();
  private readonly thumbnailTasks = new Map<HTMLCanvasElement, { cancel(): void }>();
  private readonly thumbnailVersions = new Map<HTMLCanvasElement, number>();
  #thumbnailGeneration = 0;
  readonly #mountWaits = new Set<() => void>();

  constructor(
    private readonly host: HTMLElement & { page: number; zoom: number; fit: string },
    private readonly pages: PdfPages,
    private readonly layers: PageLayers,
    private readonly hooks: PageRenderHooks,
  ) {
    this.#fitFrame = new OwnedFrame(host);
    this.#visibilityFrame = new OwnedFrame(host);
  }

  disconnectFit(): void {
    this.#fitFrame.cancel();
    this.#fitObserver?.disconnect();
    // A reconnect, possibly into another realm, builds a fresh observer from its own window.
    this.#fitObserver = undefined;
    this.#fitViewport = undefined;
  }

  scheduleUpdateFit(): void {
    this.#fitFrame.schedule(this.updateFit);
  }

  setVisibleRange(startPage: number, endPage: number): void {
    const start = Math.max(1, startPage);
    const end = Math.max(start, endPage);
    if (start === this.#visibleStart && end === this.#visibleEnd) return;
    this.#visibleStart = start;
    this.#visibleEnd = end;
    this.scheduleVisibilitySync();
  }

  scheduleVisibilitySync(): void {
    this.#visibilityFrame.schedule(() => this.syncRenderedCanvasPool());
  }

  #poolFocus(): number {
    return this.hooks.isScrollDrivenPage()
      ? (this.#visibleStart + this.#visibleEnd) / 2
      : this.host.page;
  }

  #evictCanvasPage(pageNumber: number, canvas: HTMLCanvasElement): void {
    this.versions.delete(pageNumber);
    this.#tasks.get(pageNumber)?.cancel();
    this.#tasks.delete(pageNumber);
    this.#textLayers.get(pageNumber)?.cancel();
    this.#textLayers.delete(pageNumber);
    this.#renderedPages.delete(canvas);
    releaseCanvasBackingStore(canvas);
    this.#renderedCanvasPages.delete(pageNumber);
    if (this.pages.canvases.get(pageNumber) === canvas) this.#evictedPages.add(pageNumber);
  }

  #farthestRenderedPage(excludePage: number): [number, HTMLCanvasElement] | undefined {
    const focus = this.#poolFocus();
    let victimPage = -1;
    let victimCanvas: HTMLCanvasElement | undefined;
    let victimDistance = -1;
    for (const [pageNumber, canvas] of this.#renderedCanvasPages) {
      if (pageNumber === excludePage) continue;
      const distance = Math.abs(pageNumber - focus);
      if (distance > victimDistance) {
        victimDistance = distance;
        victimPage = pageNumber;
        victimCanvas = canvas;
      }
    }
    return victimCanvas ? [victimPage, victimCanvas] : undefined;
  }

  #admitCanvasToPool(pageNumber: number, canvas: HTMLCanvasElement): boolean {
    if (this.#renderedCanvasPages.has(pageNumber)) {
      this.#renderedCanvasPages.set(pageNumber, canvas);
      this.#evictedPages.delete(pageNumber);
      return true;
    }
    if (this.#renderedCanvasPages.size >= MAX_RENDERED_PDF_CANVASES) {
      const victim = this.#farthestRenderedPage(pageNumber);
      if (victim) {
        const focus = this.#poolFocus();
        if (Math.abs(pageNumber - focus) > Math.abs(victim[0] - focus)) {
          this.#evictCanvasPage(pageNumber, canvas);
          return false;
        }
        this.#evictCanvasPage(victim[0], victim[1]);
      }
    }
    this.#evictedPages.delete(pageNumber);
    this.#renderedCanvasPages.set(pageNumber, canvas);
    return true;
  }

  /** Keeps active GPU/canvas bitmaps bounded around the visible viewport and re-renders mounted
   *  pages that re-enter the active window after earlier eviction. */
  syncRenderedCanvasPool(): void {
    if (!this.host.isConnected || this.pages.loadState.kind !== 'ready' || this.#evictedPages.size === 0) return;
    const focus = this.#poolFocus();
    const ordered = [...this.pages.canvases.keys()].sort(
      (left, right) => Math.abs(left - focus) - Math.abs(right - focus),
    );
    const activeLimit = Math.min(ordered.length, MAX_RENDERED_PDF_CANVASES);
    for (let index = 0; index < activeLimit; index++) {
      const pageNumber = ordered[index]!;
      if (!this.#evictedPages.has(pageNumber)) continue;
      const canvas = this.pages.canvases.get(pageNumber);
      if (canvas) void this.renderPage(pageNumber, canvas);
    }
  }

  /** Re-renders mounted pages closest to the active viewport first, evicting distant offscreen
   *  canvases beyond the pool ceiling so zoom/form changes stay memory- and CPU-bounded. */
  renderMountedPages(): void {
    const focus = this.#poolFocus();
    const ordered = [...this.pages.canvases.entries()].sort(
      ([left], [right]) => Math.abs(left - focus) - Math.abs(right - focus),
    );
    for (let index = MAX_RENDERED_PDF_CANVASES; index < ordered.length; index++) {
      const [pageNumber, canvas] = ordered[index]!;
      this.#evictCanvasPage(pageNumber, canvas);
    }
    const renderLimit = Math.min(ordered.length, MAX_RENDERED_PDF_CANVASES);
    for (let index = 0; index < renderLimit; index++) {
      const [pageNumber, canvas] = ordered[index]!;
      void this.renderPage(pageNumber, canvas);
    }
  }

  retireDocumentWork(): void {
    this.#fitFrame.cancel();
    this.#visibilityFrame.cancel();
    this.#visibleStart = 1;
    this.#visibleEnd = 1;
    this.cancelPendingPageMountWaits();
    for (const task of this.#tasks.values()) task.cancel();
    for (const layer of this.#textLayers.values()) layer.cancel();
    for (const task of this.thumbnailTasks.values()) task.cancel();
    for (const canvas of this.#renderedCanvasPages.values()) this.#renderedPages.delete(canvas);
    this.#tasks.clear();
    this.versions.clear();
    this.#textLayers.clear();
    this.#renderedCanvasPages.clear();
    this.#evictedPages.clear();
    this.#pendingText.clear();
    this.thumbnailTasks.clear();
    this.thumbnailVersions.clear();
  }

  releasePages(): void {
    this.#fitFrame.cancel();
    this.#visibilityFrame.cancel();
    this.#visibleStart = 1;
    this.#visibleEnd = 1;
    for (const canvas of this.pages.canvases.values()) {
      this.#renderedPages.delete(canvas);
      releaseCanvasBackingStore(canvas);
    }
    this.pages.canvases.clear();
    this.#renderedCanvasPages.clear();
    this.#evictedPages.clear();
    this.#pageCanvasRefs.clear();
    this.#textRefs.clear();
    this.fallbacks.clear();
    this.failures.clear();
    this.pages.layers.clear();
    this.thumbnailTasks.clear();
    this.thumbnailVersions.clear();
  }

  refreshFailures(): void {
    for (const [pageNumber, fallback] of this.fallbacks) {
      fallback.textContent = this.hooks.pageFailedText(pageNumber);
    }
  }

  cancelPendingPageMountWaits(): void {
    for (const cancel of [...this.#mountWaits]) cancel();
  }

  waitForPageMount(page: number): Promise<boolean> {
    if (this.pages.canvases.has(page)) return Promise.resolve(true);
    const list = this.host.shadowRoot?.querySelector(tag('virtual-list'));
    const view = this.host.ownerDocument.defaultView;
    if (!list || !view) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      let timeoutId: number | undefined;
      let hardTimeoutId: number | undefined;
      let cancel!: () => void;
      const finish = (mounted: boolean): void => {
        if (settled) return;
        settled = true;
        list.removeEventListener('lr-visible-range-change', onRange as EventListener);
        if (timeoutId !== undefined) view.clearTimeout(timeoutId);
        if (hardTimeoutId !== undefined) view.clearTimeout(hardTimeoutId);
        this.#mountWaits.delete(cancel);
        resolve(mounted);
      };
      const onRange = (): void => {
        if (this.pages.canvases.has(page)) finish(true);
        else armIdle();
      };
      cancel = () => finish(false);
      this.#mountWaits.add(cancel);
      list.addEventListener('lr-visible-range-change', onRange as EventListener);
      const armIdle = (): void => {
        if (timeoutId !== undefined) view.clearTimeout(timeoutId);
        timeoutId = view.setTimeout(() => finish(false), PAGE_MOUNT_IDLE_MS);
      };
      armIdle();
      hardTimeoutId = view.setTimeout(() => finish(false), PAGE_MOUNT_MAX_MS);
    });
  }

  updateFit = (): void => {
    const fitting = this.host.fit === 'width' || this.host.fit === 'page';
    const viewport = this.host.isConnected && fitting && this.pages.loadState.kind === 'ready'
      ? virtualListScrollContainer(this.host) : undefined;
    if (viewport !== this.#fitViewport) {
      this.#fitObserver?.disconnect();
      this.#fitViewport = viewport;
      if (viewport) {
        const ResizeObserverCtor = this.host.ownerDocument.defaultView?.ResizeObserver;
        this.#fitObserver ??= ResizeObserverCtor ? new ResizeObserverCtor(() => this.scheduleUpdateFit()) : undefined;
        this.#fitObserver?.observe(viewport);
      }
    }
    if (!viewport || !viewport.clientWidth) return;
    const canvas = this.pages.canvases.get(this.host.page);
    const page = canvas && this.#renderedPages.get(canvas);
    if (!page || !canvas?.parentElement) return;
    const original = page.getViewport({ scale: 1 });
    if (!(original.width > 0 && original.height > 0)) return;
    const style = (this.host.ownerDocument.defaultView ?? globalThis).getComputedStyle(canvas.parentElement);
    const width = viewport.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    let scale = width / original.width;
    if (this.host.fit === 'page') {
      const height = viewport.clientHeight - parseFloat(style.paddingBlockStart) - parseFloat(style.paddingBlockEnd);
      scale = Math.min(scale, height / original.height);
    }
    if (!Number.isFinite(scale) || scale <= 0) return;
    const next = clampZoom(scale);
    if (next !== this.host.zoom) {
      this.fittedZoom = next;
      this.host.zoom = next;
    }
  };

  async renderPageThumbnail(page: number, canvas: HTMLCanvasElement, options?: { width?: number | undefined }): Promise<boolean> {
    const ready = this.pages.currentDocument();
    if (!ready) return false;
    const { pageCount } = ready;
    if (!Number.isInteger(page) || page < 1 || page > pageCount) return false;
    const width = options?.width ?? DEFAULT_THUMBNAIL_WIDTH;
    if (!Number.isFinite(width) || width <= 0 || width > MAX_THUMBNAIL_WIDTH) return false;
    this.thumbnailTasks.get(canvas)?.cancel();
    this.thumbnailTasks.delete(canvas);
    const version = ++this.#thumbnailGeneration;
    this.thumbnailVersions.set(canvas, version);
    const doc = ready.doc;
    let renderTask: { promise: Promise<void>; cancel(): void } | undefined;
    try {
      const pdfPage = await doc.getPage(page);
      if (
        this.pages.currentDocument()?.doc !== doc ||
        this.thumbnailVersions.get(canvas) !== version
      ) return false;
      const unscaledViewport = pdfPage.getViewport({ scale: 1 });
      if (!Number.isFinite(unscaledViewport.width) || unscaledViewport.width <= 0) return false;
      const scale = width / unscaledViewport.width;
      const viewport = pdfPage.getViewport({ scale });
      const allocation = sizeCanvas(canvas, viewport);
      const context = canvas.getContext('2d');
      if (!context) return false;
      context.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      renderTask = pdfPage.render({ canvasContext: context, viewport });
      this.thumbnailTasks.set(canvas, renderTask);
      await renderTask.promise;
      return this.thumbnailTasks.get(canvas) === renderTask &&
        this.thumbnailVersions.get(canvas) === version &&
        this.pages.currentDocument()?.doc === doc;
    } catch (error) {
      if (isPdfRenderCancellation(error)) return false;
      throw error;
    } finally {
      if (renderTask && this.thumbnailTasks.get(canvas) === renderTask) {
        this.thumbnailTasks.delete(canvas);
      }
      if (this.thumbnailVersions.get(canvas) === version) {
        this.thumbnailVersions.delete(canvas);
      }
    }
  }

  #ownsCanvas(page: number, version: number, doc: PdfDocumentApi, canvas: HTMLCanvasElement): boolean {
    return this.pages.loadState.kind === 'ready'
      && this.pages.loadState.doc === doc
      && this.versions.get(page) === version
      && this.pages.canvases.get(page) === canvas;
  }

  /**
   * Resolves once the mounted pages have their real height and the list has corrected its position
   * for that, or after half a second. A jump must not scroll within its page before: any scroll ends
   * the correction, and the page would move away when the pages above it grow.
   */
  async heightsSettled(): Promise<void> {
    const { ownerDocument } = this.host;
    const view = ownerDocument.defaultView;
    if (!view) return;
    let late = false;
    let timer: number | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = view.setTimeout(() => { late = true; resolve(); }, 500);
    });
    let sized: number;
    do {
      sized = this.#sized;
      await Promise.race([Promise.allSettled(this.#sizing), limit]);
      // The list corrects its position with the heights it takes in, which can mount more pages.
      await afterFrameOrHidden(ownerDocument);
      await afterFrameOrHidden(ownerDocument);
    } while ((this.#sizing.size > 0 || sized !== this.#sized || !this.#listKnowsHeights()) && !late);
    view.clearTimeout(timer);
  }

  /** Whether the text of a mounted page is still on its way: its render has begun, and neither has the text
   *  arrived or failed nor has the page left. */
  textPending(page: number): boolean {
    const version = this.#pendingText.get(page);
    return version !== undefined && version === this.versions.get(page);
  }

  /** The list can take in a new row height a frame later than the row has it. */
  #listKnowsHeights(): boolean {
    const list = this.host.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    if (typeof list?.offsetForIndex !== 'function') return true;
    for (const [page, canvas] of this.pages.canvases) {
      const height = canvas.closest<HTMLElement>('[data-row-index]')?.offsetHeight;
      if (height && Math.abs(list.offsetForIndex(page) - list.offsetForIndex(page - 1) - height) > 1) return false;
    }
    return true;
  }

  async renderPage(pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
    if (this.pages.loadState.kind !== 'ready') return;
    if (!this.#admitCanvasToPool(pageNumber, canvas)) return;
    const version = ++this.#generation;
    this.versions.set(pageNumber, version);
    const doc = this.pages.loadState.doc;
    const zoom = this.host.zoom;
    let renderTask: { promise: Promise<void>; cancel(): void } | undefined;
    this.#setPageError(canvas, pageNumber, false);
    this.#tasks.get(pageNumber)?.cancel();
    this.#tasks.delete(pageNumber);
    this.#textLayers.get(pageNumber)?.cancel();
    this.#textLayers.delete(pageNumber);
    let text: Promise<void> | undefined;
    this.#pendingText.set(pageNumber, version);
    const textEnded = (): void => {
      if (this.#pendingText.get(pageNumber) === version) this.#pendingText.delete(pageNumber);
    };
    try {
      const loading = doc.getPage(pageNumber);
      this.#sizing.add(loading);
      const page = await loading.finally(() => this.#sizing.delete(loading));
      if (!this.#ownsCanvas(pageNumber, version, doc, canvas)) return;
      this.#renderedPages.set(canvas, page);
      if (this.host.fit !== 'none' && pageNumber === this.host.page) {
        this.updateFit();
        if (zoom !== this.host.zoom) return;
      }
      const viewport = page.getViewport({ scale: zoom });
      const allocation = sizeCanvas(canvas, viewport);
      this.#sized++;
      const container = this.pages.layers.get(pageNumber);
      if (container) {
        placeTextLayer(container, viewport);
        container.style.setProperty('--total-scale-factor', String(zoom * (viewport.userUnit ?? 1)));
        // PDF.js rounds the size of the layer to these steps; undefined, they leave it without a size.
        container.style.setProperty('--scale-round-x', '1px');
        container.style.setProperty('--scale-round-y', '1px');
      }
      this.hooks.prepareAnnotations(pageNumber, page, doc, viewport);
      this.layers.resizeHighlights(pageNumber, viewport);
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) throw new Error('Canvas 2D context is unavailable.');
      canvasContext.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      // AnnotationMode.ENABLE_FORMS: widget appearances stay off the canvas under native controls.
      const nativeFields = this.hooks.hasNativeFields(pageNumber);
      renderTask = page.render(nativeFields ? { canvasContext, viewport, annotationMode: 2 } : { canvasContext, viewport });
      this.#tasks.set(pageNumber, renderTask);
      text = this.renderTextLayer(pageNumber, page, viewport, version).catch((error: unknown) => {
        if (this.host.isConnected && this.#ownsCanvas(pageNumber, version, doc, canvas)) this.hooks.onRenderError(error);
      }).finally(textEnded);
      await renderTask.promise;
      if (
        !this.host.isConnected
        || this.pages.loadState.kind !== 'ready'
        || this.pages.loadState.doc !== doc
        || this.versions.get(pageNumber) !== version
        || this.pages.canvases.get(pageNumber) !== canvas
      ) return;
      this.#setPageError(canvas, pageNumber, false);
      this.failures.delete(pageNumber);
    } catch (error) {
      if (this.host.isConnected && this.#ownsCanvas(pageNumber, version, doc, canvas)) {
        this.#setPageError(canvas, pageNumber, true);
        // Announce a page's failure once; re-renders of the same failing page (zoom, scrolling it
        // back into view) keep the visible note without repeating the announcement.
        if (!this.failures.has(pageNumber)) {
          this.failures.add(pageNumber);
          this.hooks.announcePageFailure(pageNumber);
        }
        this.hooks.onRenderError(error);
      }
    } finally {
      if (!text) textEnded();
      if (renderTask && this.#tasks.get(pageNumber) === renderTask) {
        this.#tasks.delete(pageNumber);
      }
    }
  }

  #setPageError(canvas: HTMLCanvasElement, pageNumber: number, failed: boolean): void {
    const fallback = canvas.parentElement?.querySelector<HTMLElement>('[part~="page-error"]');
    if (!fallback) return;
    fallback.setAttribute('part', failed ? 'page-error page-error-visible' : 'page-error');
    fallback.hidden = !failed;
    fallback.dataset['page'] = String(failed ? pageNumber : 0);
    fallback.textContent = failed ? this.hooks.pageFailedText(pageNumber) : '';
    if (failed) this.fallbacks.set(pageNumber, fallback);
    else this.fallbacks.delete(pageNumber);
  }

  private async renderTextLayer(
    pageNumber: number,
    page: PdfPageApi,
    viewport: PdfViewportApi,
    version: number,
  ): Promise<void> {
    const container = this.pages.layers.get(pageNumber);
    if (!container || this.pages.loadState.kind !== 'ready') return;
    if (!page.streamTextContent) {
      // A scanned page has no text to wait for, but its highlights still wait for this.
      this.layers.textLayerReady(pageNumber);
      return;
    }
    const doc = this.pages.loadState.doc;
    const pdfjsLib = await this.hooks.loadLibrary();
    if (
      !pdfjsLib ||
      !pdfjsLib.TextLayer ||
      !this.host.isConnected ||
      this.pages.loadState.kind !== 'ready' ||
      this.pages.loadState.doc !== doc ||
      this.versions.get(pageNumber) !== version ||
      this.pages.layers.get(pageNumber) !== container
    ) return;
    this.layers.invalidateTextLayer(pageNumber);
    container.replaceChildren();
    const textLayer = new pdfjsLib.TextLayer({
      textContentSource: boundedPdfTextLayerSource(page.streamTextContent()),
      container,
      viewport,
    });
    this.#textLayers.set(pageNumber, textLayer);
    const current = (): boolean => this.host.isConnected
      && this.#textLayers.get(pageNumber) === textLayer
      && this.versions.get(pageNumber) === version;
    const runtimeReady = this.layers.prepareTextRuntime?.();
    const renderPromise = textLayer.render().catch((error: unknown) => {
      if (current()) this.hooks.onRenderError(error);
    });
    const settled = runtimeReady
      ? Promise.all([renderPromise, runtimeReady.catch(() => undefined)]).then(() => undefined)
      : renderPromise;
    await settled;
    if (current()) {
      this.#markTextRunParts(container);
      this.layers.textLayerReady(pageNumber);
    }
  }

  /** Runs live in the virtual list's shadow root. Expose them directly because ::part(text-layer)
   *  cannot target descendants. */
  #markTextRunParts(container: HTMLElement): void {
    const doc = container.ownerDocument;
    const walker = doc.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
    let visited = 0;
    let node: Node | null;
    while (visited++ < TEXT_QUOTE_LIMITS.maxTraversalNodes && (node = walker.nextNode())) {
      const run = node as HTMLElement;
      // Wraps the runs of one tagged element and has no place of its own.
      if (run.classList.contains('markedContent')) continue;
      if (run.localName === 'span' || run.localName === 'br') run.setAttribute('part', 'text-span');
    }
  }

  readonly #pageCanvasRefs = new PdfPageRefs(
    (pageNumber, element) => {
      this.pages.canvases.set(pageNumber, element as HTMLCanvasElement);
      void this.renderPage(pageNumber, element as HTMLCanvasElement);
    },
    (pageNumber) => {
      // Global render generations make deletion itself an invalidation: a later remount can
      // never reuse an old call's token, so this per-page map need not retain every seen page.
      this.versions.delete(pageNumber);
      const canvas = this.pages.canvases.get(pageNumber);
      this.pages.canvases.delete(pageNumber);
      this.hooks.cancelDrawing(pageNumber);
      this.fallbacks.delete(pageNumber);
      this.#tasks.get(pageNumber)?.cancel();
      this.#tasks.delete(pageNumber);
      this.#renderedCanvasPages.delete(pageNumber);
      this.#evictedPages.delete(pageNumber);
      if (canvas) {
        this.#renderedPages.delete(canvas);
        releaseCanvasBackingStore(canvas);
      }
      this.layers.releaseHighlights(pageNumber);
      // A moved viewer has its page back by then, and keeps the controls the reader is using.
      queueMicrotask(() => {
        if (!this.pages.canvases.has(pageNumber)) this.hooks.releaseAnnotations(pageNumber);
      });
    },
  );

  pageCanvasRef(pageNumber: number): (element: Element | undefined) => void {
    return this.#pageCanvasRefs.for(pageNumber);
  }

  readonly #textRefs = new PdfPageRefs(
    (pageNumber, element) => {
      this.pages.layers.set(pageNumber, element as HTMLElement);
    },
    (pageNumber) => {
      this.pages.layers.delete(pageNumber);
      this.layers.invalidateTextLayer(pageNumber);
      this.#textLayers.get(pageNumber)?.cancel();
      this.#textLayers.delete(pageNumber);
      this.layers.releaseHighlights(pageNumber);
    },
  );

  textLayerContainerRef(pageNumber: number): (element: Element | undefined) => void {
    return this.#textRefs.for(pageNumber);
  }
}
