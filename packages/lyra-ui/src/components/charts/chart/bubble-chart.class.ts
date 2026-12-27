export type { LyraSpatialBounds, LyraSpatialChartSource, LyraSpatialChartPoint, LyraSpatialChartSeries, LyraChartSpatialPointSelectDetail, LyraSpatialBinSelectDetail } from './chart.class.js';
export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail, LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from './chart.class.js';
import { property } from 'lit/decorators.js';
import { chartTypeConverter } from './chart-model.js';
import { LyraChart, type LyraChartType } from './chart.class.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartAnnotationsUnavailable, LYRA_DEFAULT_chartDataLabelsUnavailable, LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartMissingLibrary, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointLabel, LYRA_DEFAULT_chartPreparedSummaryZoom, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_chartSeriesNoData, LYRA_DEFAULT_chartSpatialDensityLegend, LYRA_DEFAULT_chartStackTotalsUnavailable, LYRA_DEFAULT_chartSummaryEmpty, LYRA_DEFAULT_chartSummaryWithData, LYRA_DEFAULT_chartValuePercentageLabel, LYRA_DEFAULT_chartZoomUnavailable, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartMarkSummary } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/**
 * `<lr-bubble-chart>` — `<lr-chart>` with a `"bubble"` default and the mirrored writable type. Feed
 * points via `LyraChartSeries.points`, whose exported `LyraChartPoint` type carries
 * `x`/`y`, optional bubble `r` (radius), and an optional per-point `label`.
 *
 * Prepared-data compatibility follows the current writable type: line accepts series, bar
 * accepts series/categories, radial category types accept categories. Spatial types require
 * the spatial source route with bounded density and exact original point identity.
 *
 * @customElement lr-bubble-chart
 * @status stable
 * @since 4.0.0
 */
export class LyraBubbleChart extends LyraChart {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chart: LYRA_DEFAULT_chart,
    chartAnnotationsUnavailable: LYRA_DEFAULT_chartAnnotationsUnavailable,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartDataLabelsUnavailable: LYRA_DEFAULT_chartDataLabelsUnavailable,
    chartDataSampled: LYRA_DEFAULT_chartDataSampled,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartMissingLibrary: LYRA_DEFAULT_chartMissingLibrary,
    chartPlotSampled: LYRA_DEFAULT_chartPlotSampled,
    chartPointLabel: LYRA_DEFAULT_chartPointLabel,
    chartPreparedSummary: LYRA_DEFAULT_chartPreparedSummary,
    chartPreparedSummaryZoom: LYRA_DEFAULT_chartPreparedSummaryZoom,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSeriesLabel: LYRA_DEFAULT_chartSeriesLabel,
    chartSeriesNoData: LYRA_DEFAULT_chartSeriesNoData,
    chartSpatialDensityLegend: LYRA_DEFAULT_chartSpatialDensityLegend,
    chartStackTotalsUnavailable: LYRA_DEFAULT_chartStackTotalsUnavailable,
    chartSummary: LYRA_DEFAULT_chartSummary,
    chartSummaryEmpty: LYRA_DEFAULT_chartSummaryEmpty,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartSummaryWithData: LYRA_DEFAULT_chartSummaryWithData,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    chartValuePercentageLabel: LYRA_DEFAULT_chartValuePercentageLabel,
    chartZoomUnavailable: LYRA_DEFAULT_chartZoomUnavailable,
    liteChartCustomMarkSummary: LYRA_DEFAULT_liteChartCustomMarkSummary,
    liteChartMarkSummary: LYRA_DEFAULT_liteChartMarkSummary,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    resetZoom: LYRA_DEFAULT_resetZoom,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Chart type. Defaults to `bubble`; a `type` attribute or property write changes it, and an unrecognized value falls back to `bar`. */
  @property({ converter: chartTypeConverter('bubble') })
  override type: LyraChartType = 'bubble';
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-bubble-chart': LyraBubbleChart;
  }
}
