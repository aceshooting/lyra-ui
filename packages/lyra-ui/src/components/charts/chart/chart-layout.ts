import { hasSlotContent } from '../../../internal/slot-content.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import type { LyraChartArea, RuntimeChart } from './chart-types.js';
import { chartDatasetValue } from './chart-dataset-values.js';
import type { ChartHost, LyraChartEventMap } from './chart-host.js';
import type { ChartModel } from './chart-model.js';

export type ZoomRuntimeChart = RuntimeChart & {
  scales?: Partial<Record<string, { min: number; max: number; type: string }>>;
  getInitialScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
  isZoomedOrPanned?(): boolean;
};

/** Track the live plot area and zoom window across canvas updates. */
export class ChartLayout {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly controls: {
      zoom(value: boolean): void;
      zoomed(): boolean;
      notify(detail: LyraChartEventMap['lr-zoom']['detail']): void;
      supportsZoom(): boolean;
    },
  ) {}

  get zoomed(): boolean { return this.controls.zoomed(); }
  set zoomed(value: boolean) { this.controls.zoom(value); }
  get supportsZoom(): boolean { return this.controls.supportsZoom(); }
  notify(detail: LyraChartEventMap['lr-zoom']['detail']): void { this.controls.notify(detail); }

  applyZoomLimits(chart: RuntimeChart): void {
    const { model } = this;
    if (!this.host.zoomable || !this.host.zoomLimits || model.spatialActive) return;
    const original = (chart as RuntimeChart & { getInitialScaleBounds?(): Record<string, { min: number; max: number }> }).getInitialScaleBounds?.();
    const options = chart.options['plugins'] as { zoom?: { limits?: Record<string, { min: number; max: number }> } };
    const limits = options?.zoom?.limits;
    if (!original || !limits) return;
    for (const axis of ['x', 'y'] as const) {
      const extent = original[axis];
      if (!extent || !model.zoomMode.includes(axis) || !chartDatasetValue(this.host.zoomLimits, axis)) continue;
      const rows = model.visualRows;
      if (rows?.length && model.categoryAxis() === axis) {
        const bounds = model.zoomBounds(axis, rows[0]!, rows[rows.length - 1]!);
        const first = rows.findIndex(row => row >= bounds.min);
        const past = rows.findIndex(row => row > bounds.max);
        const last = past === -1 ? rows.length - 1 : past - 1;
        if (first >= 0 && last >= first) limits[axis] = { min: first, max: last };
      } else {
        limits[axis] = model.zoomBounds(axis, extent.min, extent.max);
      }
    }
  }
  // Chart.js computes overlay geometry after render. Cache it without scheduling a second Lit update.
  resolvedChartArea?: LyraChartArea;
  doughnutOpening?: { x: number; y: number; size: number };
  #chartAreaUpdateQueued = false;
  // Reset calls onZoomComplete synchronously. Suppress that stale event.
  suppressZoomComplete = false;
  replacingCategoryWindow = false;
  setCategoryWindow(range?: LyraChartCategoryRange): void {
    const previous = this.model.categoryWindow;
    if (previous?.startIndex === range?.startIndex && previous?.endIndex === range?.endIndex) return;
    this.model.categoryWindow = range;
    this.replacingCategoryWindow = true;
    // The model owns the range, so even the first zoom needs a synthetic change.
    this.host.requestUpdate('categoryWindow', null);
  }

  updateDoughnutOpening(chart: RuntimeChart): void {
    if (chart.config.type !== 'doughnut') return;
    let opening: typeof this.doughnutOpening;
    for (let index = 0; index < chart.data.datasets.length; index++) {
      if (!chart.isDatasetVisible(index)) continue;
      type Geometry = { x: number; y: number; innerRadius: number };
      const meta = chart.getDatasetMeta?.(index) as { data?: (Geometry & {
        getProps?(keys: (keyof Geometry)[], final: boolean): Geometry;
      })[] } | undefined;
      const element = meta?.data?.[0];
      const arc = element?.getProps?.(['x', 'y', 'innerRadius'], true) ?? element;
      if (!arc || !Number.isFinite(arc.x) || !Number.isFinite(arc.y) || !Number.isFinite(arc.innerRadius)) continue;
      const size = Math.max(0, arc.innerRadius) * Math.SQRT2;
      if (!opening || size < opening.size) opening = { x: arc.x, y: arc.y, size };
    }
    const previous = this.doughnutOpening;
    if (previous?.x === opening?.x && previous?.y === opening?.y && previous?.size === opening?.size) return;
    this.doughnutOpening = opening;
    this.#queueChartAreaUpdate();
  }

  updateChartArea(chart: RuntimeChart | undefined = this.host.chart): void {
    const area = chart?.chartArea;
    if (!area) return;
    const next: LyraChartArea = {
      top: Number(area.top),
      left: Number(area.left),
      right: Number(area.right),
      bottom: Number(area.bottom),
      width: Number(area.width),
      height: Number(area.height),
    };
    if (![next.top, next.left, next.right, next.bottom, next.width, next.height].every(Number.isFinite))
      return;
    const previous = this.resolvedChartArea;
    if (
      previous &&
      previous.top === next.top &&
      previous.left === next.left &&
      previous.right === next.right &&
      previous.bottom === next.bottom &&
      previous.width === next.width &&
      previous.height === next.height
    ) {
      return;
    }
    this.resolvedChartArea = next;
    // Only request an overlay re-render when the consumer actually slotted center content.
    if (hasSlotContent(this.host, 'center')) this.#queueChartAreaUpdate();
  }

  #queueChartAreaUpdate(): void {
    if (!this.#chartAreaUpdateQueued) {
      this.#chartAreaUpdateQueued = true;
      queueMicrotask(() => {
        this.#chartAreaUpdateQueued = false;
        if (this.host.isConnected) this.host.requestUpdate('canvasPresentation', null);
      });
    }
  }

  /** Whether one scale currently differs from the zoom plugin's stored initial bounds. */
  isScaleZoomed(chart: ZoomRuntimeChart, axis: string): boolean {
    const initial = chart.getInitialScaleBounds?.()[axis];
    const scale = chart.scales?.[axis];
    if (!initial || !scale) return !!chart.getZoomedScaleBounds?.()[axis];
    return scale.min !== initial.min || scale.max !== initial.max;
  }

  /** Captures only scales that are still zoomed, ignoring stale limits left by prior option swaps. */
  captureZoomedBounds(
    chart: ZoomRuntimeChart,
  ): Record<string, { min: number; max: number } | undefined> | undefined {
    const bounds = chart.getZoomedScaleBounds?.();
    if (!bounds) return undefined;
    const active: Record<string, { min: number; max: number } | undefined> = {};
    for (const [id, range] of Object.entries(bounds)) {
      if (range && this.isScaleZoomed(chart, id)) active[id] = range;
    }
    return active;
  }

  /** Re-applies the range the user zoomed or panned to, which a swap of the options object drops. */
  restoreZoomedBounds(
    chart: RuntimeChart,
    bounds: Record<string, { min: number; max: number } | undefined> | undefined
  ): void {
    if (this.model.spatialActive || !bounds || typeof chart.zoomScale !== 'function') return;
    for (const [id, range] of Object.entries(bounds)) {
      if (id === this.model.zoomRangeAxis && (this.model.categoryWindow || this.replacingCategoryWindow)) continue;
      if (range && Number.isFinite(range.min) && Number.isFinite(range.max)) {
        chart.zoomScale(id, { min: range.min, max: range.max }, 'none');
      }
    }
  }
}
