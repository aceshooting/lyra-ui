export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail, LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from './chart.class.js';
import { property } from 'lit/decorators.js';
import { chartTypeConverter } from './chart-model.js';
import { LyraChart, type LyraChartType } from './chart.class.js';

/**
 * `<lr-polar-area-chart>` — `<lr-chart>` with a `"polarArea"` default and the mirrored writable type.
 *
 * Prepared-data compatibility follows the current writable type: line accepts series, bar
 * accepts series/categories, radial category types accept categories. Spatial types require
 * their own source route and reject these prepared kinds.
 *
 * The radial value scale hides its tick labels by default; the data table and tooltips still carry
 * the values. Set `config = { options: { scales: { r: { ticks: { display: true } } } } }` to show them.
 *
 * @customElement lr-polar-area-chart
 * @status stable
 * @since 4.0.0
 */
export class LyraPolarAreaChart extends LyraChart {
  /** Chart type. Defaults to `polarArea`; a `type` attribute or property write changes it, and an unrecognized value falls back to `bar`. */
  @property({ converter: chartTypeConverter('polarArea') })
  override type: LyraChartType = 'polarArea';

  protected override get hidesRadialTickLabels(): boolean { return true; }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-polar-area-chart': LyraPolarAreaChart;
  }
}
