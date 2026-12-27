export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail, LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from './chart.class.js';
import { property } from 'lit/decorators.js';
import { chartTypeConverter } from './chart-model.js';
import { LyraChart, type LyraChartType } from './chart.class.js';

/**
 * `<lr-doughnut-chart>` — `<lr-chart>` with a `"doughnut"` default and the mirrored writable type.
 *
 * Prepared-data compatibility follows the current writable type: line accepts series, bar
 * accepts series/categories, radial category types accept categories. Spatial types require
 * their own source route and reject these prepared kinds.
 *
 * @customElement lr-doughnut-chart
 * @status stable
 * @since 4.0.0
 */
export class LyraDoughnutChart extends LyraChart {
  /** Chart type. Defaults to `doughnut`; a `type` attribute or property write changes it, and an unrecognized value falls back to `bar`. */
  @property({ converter: chartTypeConverter('doughnut') })
  override type: LyraChartType = 'doughnut';
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-doughnut-chart': LyraDoughnutChart;
  }
}
