import { finiteRange } from '../../../internal/numbers.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { CanvasHitResult, LiteChartCanvasFast, LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';
import { canDirectStreamLiteCanvas, isLiteChartCanvasEligible } from './lite-chart-eligibility.js';
import type { LiteChartHost } from './lite-chart-host.js';
import type { LiteChartInputs } from './lite-chart-inputs.js';
import type { LiteChartModel } from './lite-chart-model.js';
import { liteChartParts, pointerSvgPosition, type LiteChartPlot } from './lite-chart-plot.js';
import type { LiteChartTable } from './lite-chart-table.js';
import type { LiteChartZoom } from './lite-chart-zoom.js';

const BAR_GROUP_GAP = 0.2;

/** `requestUpdate()` arguments for a streamed point. Without the new value Lit reads `datasets`, which copies every point. */
export const LITE_CHART_STREAM_UPDATE = ['datasets', undefined, undefined, true, true] as const;

export interface LiteChartCanvasControllerHooks {
  readonly svgEl: () => SVGSVGElement | undefined;
  readonly canvasEl: () => HTMLCanvasElement | undefined;
  readonly crosshairEl: () => HTMLElement | undefined;
  readonly zoom: () => LiteChartZoom | undefined;
  readonly preparedInvalid: () => boolean;
  readonly dataTableVisible: () => boolean;
  readonly effectiveMaxBarWidth: () => number | undefined;
  readonly effectiveMinBarHeight: () => number | undefined;
  readonly effectiveLocale: () => string;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly emitPoint: (datasetIndex: number, index: number) => void;
  readonly announce: (text: string) => void;
  readonly requestStreamUpdate: () => void;
}

/**
 * Coordinates the lazy Canvas 2D fast-path renderer, direct canvas stream repaints, hover/click
 * hit-testing, and keyboard cursor navigation for dense `<lr-lite-chart>` plots.
 */
export type LiteChartCanvasHost = LiteChartHost & {
  readonly loading: boolean;
  readonly withLegend: boolean;
  readonly barGapRatio?: number;
};

export class LiteChartCanvasController {
  #canvasFast?: LiteChartCanvasFast;
  /** The browser gives this chart no 2D context. */
  #unavailable = false;
  #geometry?: LiteChartCanvasGeometry;
  #lastHit?: CanvasHitResult;
  #cursorIndex = 0;
  #cursorDataset?: number;
  readonly #streamFrame: OwnedFrame;
  #cancelStreamSettle?: () => void;

  constructor(
    private readonly host: LiteChartCanvasHost,
    private readonly model: LiteChartModel,
    private readonly plot: LiteChartPlot,
    private readonly inputs: LiteChartInputs,
    private readonly table: LiteChartTable,
    private readonly hooks: LiteChartCanvasControllerHooks,
  ) {
    this.#streamFrame = new OwnedFrame(host as never);
  }

  get geometry(): LiteChartCanvasGeometry | undefined {
    return this.#geometry;
  }

  set geometry(value: LiteChartCanvasGeometry | undefined) {
    this.#geometry = value;
  }

  get streamPending(): boolean {
    return this.#streamFrame.pending;
  }

  /** Whether to paint on the canvas. The marks stay SVG while the canvas code or its context cannot be had. */
  isEligible(): boolean {
    return !this.#unavailable && !this.plot.partFailed('canvas') && this.#wantsCanvas();
  }

  #wantsCanvas(): boolean {
    return isLiteChartCanvasEligible(
      this.host,
      this.model,
      this.hooks.preparedInvalid(),
      this.inputs.hasTypedArrayData,
    );
  }

  preloadIfEligible(): void {
    if (this.#wantsCanvas()) this.#loadPainter();
  }

  #loadPainter(): void {
    this.plot.ensurePart('canvas', () => this.syncPaint());
  }

  canDirectStream(): boolean {
    return canDirectStreamLiteCanvas(
      this.host,
      this.model,
      this.#geometry,
      this.hooks.canvasEl(),
      this.hooks.preparedInvalid(),
      this.hooks.dataTableVisible(),
    );
  }

  scheduleDirectStream(): void {
    if (!this.#streamFrame.pending) this.#streamFrame.schedule(() => this.flushStream());
    this.scheduleStreamSettle();
  }

  cancelStreamRepaint(): void {
    this.#streamFrame.cancel();
    this.#cancelStreamSettle?.();
    this.#cancelStreamSettle = undefined;
  }

  private scheduleStreamSettle(): void {
    this.#cancelStreamSettle?.();
    this.#cancelStreamSettle = undefined;
    const view = this.host.ownerDocument?.defaultView;
    if (!this.host.isConnected || !view) return;
    const settle = (): void => {
      this.#cancelStreamSettle = undefined;
      if (!this.host.isConnected || !this.inputs.streamBuffer) return;
      this.table.rows = undefined;
      this.table.listMemo = undefined;
      this.table.sampledListMemo = undefined;
      this.hooks.requestStreamUpdate();
    };
    const handle = view.setTimeout(settle, 250);
    this.#cancelStreamSettle = () => view.clearTimeout(handle);
  }

  flushStream(): void {
    this.#streamFrame.cancel();
    const buffer = this.inputs.streamBuffer;
    const geom = this.#geometry;
    const canvas = this.hooks.canvasEl();
    if (!buffer || !geom || !canvas || !this.host.isConnected) return;
    const next = buffer.canvasGeometry(
      geom,
      this.model.seriesVisibility().indexes,
      this.host.withoutZeroBaseline,
    );
    this.#geometry = next.geometry;
    if (this.#canvasFast) {
      this.#checkPaint(this.#canvasFast.paintStream(canvas, this.#geometry, buffer, this.model, this.host, this.paintOptions()));
    } else {
      this.syncPaint();
    }
    if (next.domainChanged) this.hooks.requestStreamUpdate();
  }

  paintOptions() {
    return {
      groupGap: finiteRange(this.host.barGapRatio ?? BAR_GROUP_GAP, BAR_GROUP_GAP, 0, 1),
      maxBarWidth: this.hooks.effectiveMaxBarWidth(),
      minBarHeight: this.hooks.effectiveMinBarHeight(),
      pointRadius: 4,
    };
  }

  invalidatePaint(): void {
    this.#canvasFast?.invalidatePaint();
  }

  paint(brushOnly = false): void {
    const geom = this.#geometry;
    const canvas = this.hooks.canvasEl();
    if (!geom || !canvas || !this.#canvasFast) return;
    const reuse = brushOnly && !this.streamPending && !this.inputs.streamBuffer && !this.#unavailable;
    this.#checkPaint(this.#canvasFast.paint(canvas, geom, this.model, this.host, this.paintOptions(), reuse));
  }

  /** Keep a visible cursor on the repainted plot. Fall back to SVG if painting failed. */
  #checkPaint(painted: boolean): void {
    if (painted) {
      const hair = this.hooks.crosshairEl();
      if (hair && !hair.hidden && this.#geometry) {
        this.#canvasFast?.refreshCrosshair(this.#geometry, this.model, hair,
          this.#lastHit?.index ?? this.#cursorIndex, this.#lastHit?.datasetIndex ?? this.#cursorDataset);
      }
      return;
    }
    if (this.#unavailable) return;
    this.#unavailable = true;
    // A request during the update that painted would run a second update right after it.
    queueMicrotask(() => { if (this.host.isConnected) this.hooks.requestStreamUpdate(); });
  }

  syncPaint(brushOnly = false): void {
    const canvas = this.hooks.canvasEl();
    if (!this.#geometry || !canvas) {
      this.invalidatePaint();
      this.#lastHit = undefined;
      this.#canvasFast?.hideCrosshair(this.hooks.crosshairEl());
      return;
    }
    if (this.#canvasFast) {
      this.paint(brushOnly);
      return;
    }
    if (liteChartParts.canvas.loaded) {
      this.#canvasFast = new liteChartParts.canvas.loaded.LiteChartCanvasFast(this.host);
      this.paint();
      return;
    }
    this.#loadPainter();
  }

  hasThemeChanged(): boolean {
    return this.#canvasFast?.hasThemeChanged() ?? false;
  }

  clearThemeCache(): void {
    this.#canvasFast?.clearThemeCache();
  }

  hideCrosshair(): void {
    this.#canvasFast?.hideCrosshair(this.hooks.crosshairEl());
  }

  dispose(): void {
    this.#lastHit = undefined;
    this.#geometry = undefined;
    this.#unavailable = false;
    this.#canvasFast?.dispose();
    this.#canvasFast = undefined;
  }

  onPointerMove(event: PointerEvent): void {
    if (this.#streamFrame.pending) this.flushStream();
    const geom = this.#geometry;
    if (!geom || !this.#canvasFast) return;
    const zoom = this.hooks.zoom();
    if (this.host.zoomable && this.model.zoomSupported) zoom?.onPointerMove(event);
    if (zoom?.drag) {
      this.hideCrosshair();
      return;
    }
    const pos = pointerSvgPosition(this.hooks.svgEl(), event);
    if (!pos) return;
    this.#lastHit = this.#canvasFast.hoverAt(pos.x, pos.y, geom, this.model, this.hooks.crosshairEl(), this.paintOptions());
    this.#publishHit();
  }

  onPointerLeave(): void {
    this.#lastHit = undefined;
    this.#canvasFast?.hideCrosshair(this.hooks.crosshairEl());
  }

  onClick(event: MouseEvent): void {
    if (this.#streamFrame.pending) this.flushStream();
    const geom = this.#geometry;
    if (!geom || !this.#canvasFast) return;
    const pos = pointerSvgPosition(this.hooks.svgEl(), event);
    const hit = pos
      ? this.#canvasFast.hoverAt(pos.x, pos.y, geom, this.model, this.hooks.crosshairEl(), this.paintOptions())
      : this.#lastHit;
    if (!hit) return;
    this.#lastHit = hit;
    this.#cursorIndex = hit.index;
    this.#cursorDataset = hit.datasetIndex;
    this.#publishHit();
    this.hooks.emitPoint(hit.datasetIndex, hit.index);
  }

  /** In a sync group, the shared crosshair takes the place of the chart's own. */
  #publishHit(): void {
    if (this.plot.publishCanvasIndex(this.#lastHit?.index)) this.hideCrosshair();
  }

  onKeyDown(event: KeyboardEvent): void {
    if (this.#streamFrame.pending) this.flushStream();
    const geom = this.#geometry;
    if (!geom || !this.#canvasFast) return;
    const next = this.#canvasFast.handleKeyDown(event, geom, this.model, this.hooks.crosshairEl(), {
      cursorIndex: this.#cursorIndex,
      cursorDataset: this.#cursorDataset,
      lastHit: this.#lastHit,
      locale: this.hooks.effectiveLocale(),
      emitPoint: this.hooks.emitPoint,
      announce: this.hooks.announce,
      spokenText: (...datum) => this.table.spokenText(...datum),
      localize: this.hooks.localize,
    });
    if (next) {
      this.#cursorIndex = next.cursorIndex;
      this.#lastHit = next.lastHit;
      this.#cursorDataset = next.lastHit?.datasetIndex ?? this.#cursorDataset;
      this.#publishHit();
    }
  }
}
