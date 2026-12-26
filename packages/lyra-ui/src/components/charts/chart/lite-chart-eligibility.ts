/** Which paint and append path a lite chart uses. Read on every render, so it stays apart from the
 *  ring buffer and the canvas painter, which load when a chart first needs them. */
import { finiteCount, finiteNumber } from '../../../internal/numbers.js';
import { chartSeriesValueLimit } from './chart-series-bounds.js';
import { MAX_LITE_CHART_RECORDS, normalizeChartRecordLimit } from './chart-table-sampling.js';
import type { LiteChartHost, LyraLiteChartScale, LyraLiteChartType } from './lite-chart-host.js';

/** Points per block of the ring buffer's min/max index; a power of two. */
export const STREAM_BLOCK_SIZE = 256;

/**
 * Returns the bounded ring-buffer capacity when `<lr-lite-chart>.appendData()` can stream through
 * a zero-copy columnar ring buffer, or `0` when the chart must use the standard append path.
 */
export function canUseLiteChartStreamBuffer(
  host: Pick<LiteChartHost, 'datasets' | 'zoomable' | 'withOverview'>,
  model: { readonly polar: boolean; readonly type: LyraLiteChartType; readonly preparedActive: boolean },
  maxPoints: number,
  domainLength: number,
): number {
  if (model.preparedActive) return 0;
  if (model.polar || model.type === 'scatter') return 0;
  const datasets = host.datasets;
  if (datasets.length === 0) return 0;
  for (let i = 0; i < datasets.length; i += 1) {
    const series = datasets[i]!;
    if (Array.isArray(series.colors) || Array.isArray(series.points)) return 0;
  }
  const long = host.zoomable || host.withOverview;
  const bound = chartSeriesValueLimit(datasets.length, 1, long);
  const requested = Math.max(0, finiteCount(maxPoints, 0));
  if (requested > 0) return Math.min(requested, bound);
  // Keep small unbounded charts lightweight; switch to the ring buffer once streams grow large.
  return domainLength >= STREAM_BLOCK_SIZE ? bound : 0;
}

/** Whether `<lr-lite-chart>` should use the Canvas 2D mark layer for the current inputs and renderer mode. */
export function isLiteChartCanvasEligible(
  host: LiteChartHost & { readonly loading: boolean },
  model: {
    readonly polar: boolean;
    readonly type: LyraLiteChartType;
    readonly preparedActive: boolean;
    readonly categoryInteraction: boolean;
    zoomWindow(): { readonly start: number; readonly end: number } | null;
    recordCount(): number;
    seriesVisibility(): { readonly indexes: readonly number[] };
  },
  preparedInvalid: boolean,
  hasTypedArrayData: boolean,
): boolean {
  if (host.renderer === 'svg') return false;
  if (host.loading || preparedInvalid) return false;
  if (model.polar || host.layout === 'scroll' || model.preparedActive) return false;
  // The canvas spreads bars over the whole plot, so own origins and slot widths need SVG.
  if (model.type === 'bar' && (host.barX !== undefined || finiteNumber(host.barSlotWidth ?? 0, 0) > 0 || model.categoryInteraction)) return false;
  if (host.renderer === 'canvas') return true;
  const threshold = finiteCount(host.canvasThreshold, 1_000);
  const zoom = model.zoomWindow();
  const windowLen = zoom ? zoom.end - zoom.start + 1 : model.recordCount();
  const visibleSeries = model.seriesVisibility().indexes.length;
  const totalPoints = windowLen * visibleSeries;
  if (totalPoints <= threshold) return false;
  return (
    hasTypedArrayData ||
    threshold !== 1_000 ||
    normalizeChartRecordLimit(host.maxRecords, MAX_LITE_CHART_RECORDS) > threshold ||
    model.type === 'scatter' ||
    (model.type === 'line' && (totalPoints > 10_000 || (!host.zoomable && !host.withOverview && totalPoints > 2_000)))
  );
}

/** Whether a streamed `appendData()` tick can repaint Canvas 2D directly with zero Lit re-render. */
export function canDirectStreamLiteCanvas(
  host: LiteChartHost & { readonly isConnected: boolean; readonly loading: boolean; readonly withLegend: boolean },
  model: {
    readonly preparedActive: boolean;
    effectiveYScale(): LyraLiteChartScale;
    zoomWindow(): { readonly start: number; readonly end: number } | null;
  },
  geom: { readonly kind: 'line' | 'bar' | 'scatter' } | undefined,
  canvasEl: HTMLCanvasElement | undefined,
  preparedInvalid: boolean,
  dataTableVisible: boolean,
): boolean {
  return (
    host.isConnected &&
    geom !== undefined &&
    canvasEl !== undefined &&
    (geom.kind === 'line' || geom.kind === 'bar') &&
    !host.loading &&
    !preparedInvalid &&
    !model.preparedActive &&
    !dataTableVisible &&
    !host.withOverview &&
    model.zoomWindow() === null &&
    (!host.withLegend ||
      host.legendDisplay === 'label' ||
      (host.legendDisplay === 'auto' && !host.formatter && !host.legendText)) &&
    !(typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '') &&
    host.annotations.length === 0 &&
    host.categoryBands.length === 0 &&
    host.missingCategories.length === 0 &&
    host.xRange === null &&
    host.defaultWindow === null &&
    model.effectiveYScale() === 'linear' &&
    (geom.kind !== 'bar' || !host.stacked)
  );
}
