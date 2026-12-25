import type { LyraSpatialBounds, LyraChartSpatialPointSelectDetail, LyraSpatialBinSelectDetail } from '../../../utilities/data-spatial.js';
import type { LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraChartGrid } from './chart-axis-options.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { LyraChartLegendKey, LyraChartLegendVisibilityChangeDetail, LyraChartDatumVisibilityChangeDetail } from './chart-legend-visibility.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import type { LyraChartZoomAxis, LyraChartZoomLimits, LyraChartAnnotation, LyraChartInstance, LyraChartConfiguration, LyraChartIndexAxis, LyraChartPlugin, LyraChartSeries } from './chart-types.js';

export type LyraChartType =
  | 'line'
  | 'bar'
  | 'scatter'
  | 'pie'
  | 'doughnut'
  | 'radar'
  | 'polarArea'
  | 'bubble';

/** Complete cartesian axes, including their ticks, labels, borders and grid lines. */
export type LyraChartAxes = LyraChartGrid;
/** Controls category mark sampling independently of the generated table. */
export type LyraChartSampling = 'auto' | 'none';
/** Scale type for a chart's value axis. The categorical axis is never affected. */
export type LyraChartScaleType = 'linear' | 'logarithmic';

export type LyraChartLayoutPosition =
  | 'left'
  | 'top'
  | 'right'
  | 'bottom'
  | 'center'
  | 'chartArea'
  | { [scaleId: string]: number };
export type LyraChartLegendPosition = LyraChartLayoutPosition | 'start' | 'end' | 'auto';
/** Dataset toggles, or shared category toggles for pie/doughnut/polar-area charts. */
export type LyraChartLegendMode = 'auto' | 'dataset' | 'datum';
/** Text shown in the DOM legend, independently of tooltip and axis formatting. */
export type LyraChartLegendDisplay = 'auto' | 'label' | 'value' | 'percentage' | 'value-percentage';
export type LyraChartValueFormatterContext = 'tick' | 'tooltip' | 'legend' | 'table';
export type LyraChartValueFormatter = (
  value: number,
  context: LyraChartValueFormatterContext,
  axis?: LyraChartFormatterAxis,
) => string;

export type LyraChartFormatSurface =
  | LyraChartValueFormatterContext
  | 'visual'
  | 'spoken'
  | 'export';

/** Identifies which numeric component of a structured datum the formatter receives. */
export type LyraChartStatistic =
  | 'x'
  | 'y'
  | 'r'
  | 'min'
  | 'q1'
  | 'median'
  | 'q3'
  | 'max'
  | 'total'
  /** A point's `colorValue` third variable. */
  | 'color';

/**
 * The scale a formatted number belongs to: the two cartesian value axes (`y`, and `y2` for a
 * `LyraChartSeries.axis: 'y2'` series), the `x` scale wherever it carries numbers rather than
 * categories (scatter/bubble, and a horizontal bar/line), and the single radial `r` scale of a
 * radar/polar-area chart. `undefined` where there is no axis at all -- a pie/doughnut slice, or a
 * surface whose value is not bound to one scale.
 */
export type LyraChartFormatterAxis = 'x' | 'y' | 'y2' | 'r';

export interface LyraChartFormatterContext {
  readonly value: number;
  readonly surface: LyraChartFormatSurface;
  readonly datasetIndex?: number;
  readonly index?: number;
  readonly label?: string;
  readonly seriesLabel?: string;
  readonly statistic?: LyraChartStatistic;
  /**
   * Which scale this number is plotted against. Two axes usually exist precisely because they
   * carry different units, so without it one formatter cannot render a secondary axis correctly --
   * the gap that forced dual-axis and scatter charts onto the raw `config` tick callback, which
   * bypasses this formatter and so drops the same unit text from the data table, the CSV export and
   * the spoken announcement.
   */
  readonly axis?: LyraChartFormatterAxis;
  /**
   * Fraction in [0, 1] of the represented total. DOM legends use their represented entries.
   * For the tooltip, table and spoken text of a pie, doughnut or polar-area slice, the denominator is the sum of
   * absolute sampled slice values in the same dataset, including hidden slices. A zero total
   * gives zero. Null and non-finite slices do not contribute.
   */
  readonly percentage?: number;
}

export type LyraChartFormatter = (context: LyraChartFormatterContext) => string;
export type LyraChartFormatterMetadata = Omit<
  LyraChartFormatterContext,
  'surface' | 'value'
>;

/**
 * Tooltip title/footer formatter. Chart.js calls its own `title`/`footer` tooltip callbacks once
 * per tooltip render against every hovered item, not once per item like the label path -- so
 * unlike `LyraChartFormatter`, this receives every hovered item's context at once, each in the
 * same `LyraChartFormatterContext` shape `formatter`'s `'tooltip'` surface already produces (one
 * entry per dataset the tooltip covers, e.g. every stacked series sharing the hovered category).
 * The property itself being unset -- not the formatter's return value -- is what leaves Chart.js's
 * own default title (the shared category label) or default footer (none) in place.
 */
export type LyraChartTooltipGroupFormatter = (
  items: readonly LyraChartFormatterContext[],
) => string;

export type LyraChartExportFormat = 'csv' | 'png';

export type LyraChartDatumKind = 'bar' | 'point' | 'segment' | 'slice' | 'box';
type LyraCoreChartDatumKind = Exclude<LyraChartDatumKind, 'box'>;

/** Input-neutral detail shared by every chart-family `lr-datum-activate` event. */
export interface LyraChartDatumActivateDetail<
  TKind extends LyraChartDatumKind = LyraChartDatumKind,
  TValue = unknown
> {
  /** Histogram bin endpoints in source units. The upper endpoint is exclusive unless upperInclusive is true. */
  readonly binRange?: readonly [number, number];
  /** Present for histogram bins. The last bin includes its upper endpoint. */
  readonly upperInclusive?: boolean;
  readonly kind: TKind;
  readonly datasetIndex: number;
  readonly index: number;
  readonly label: string | undefined;
  readonly value: TValue;
}

export interface LyraChartEventMap {
  'lr-spatial-point-select': CustomEvent<LyraChartSpatialPointSelectDetail>;
  'lr-spatial-bin-select': CustomEvent<LyraSpatialBinSelectDetail>;
  'lr-source-point-select': CustomEvent<LyraChartSourcePointSelectDetail>;
  'lr-source-category-select': CustomEvent<LyraChartSourceCategorySelectDetail>;
  /** A data point, segment or generated-table value was activated by pointer or keyboard. */
  'lr-point-activate': CustomEvent<{
    datasetIndex: number;
    index: number;
    label: string | undefined;
    value: unknown;
  }>;
  'lr-zoom': CustomEvent<{ zoomed: boolean; range?: LyraChartCategoryRange | { min: number; max: number } }>;
  /** Canonical name for the legend-visibility veto point. */
  'lr-legend-visibility-change-request': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  'lr-legend-visibility-change': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  /** Canonical name for the datum-visibility veto point. */
  'lr-datum-visibility-change-request': CustomEvent<LyraChartDatumVisibilityChangeDetail>;
  'lr-datum-visibility-change': CustomEvent<LyraChartDatumVisibilityChangeDetail>;
  'lr-datum-activate': CustomEvent<
    LyraChartDatumActivateDetail<LyraCoreChartDatumKind>
  >;
}

/** Public inputs read by the chart controllers. */
export interface ChartHost extends LyraElement<LyraChartEventMap> {
  type: LyraChartType;
  viewport: LyraSpatialBounds | null;
  selectedPointId: string;
  labels: string[];
  maxRecords: number;
  sampling: LyraChartSampling;
  datasets: readonly LyraChartSeries[];
  datasetKeys?: readonly LyraChartLegendKey[] | undefined;
  datumKeys?: readonly LyraChartLegendKey[];
  hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  hiddenDatumKeys?: readonly LyraChartLegendKey[];
  hiddenDatums: readonly number[];
  legendMode: LyraChartLegendMode;
  legendDisplay: LyraChartLegendDisplay;
  description: string | null;
  grid: LyraChartGrid;
  axes: LyraChartAxes;
  size: LyraSize;
  indexAxis: LyraChartIndexAxis;
  label: string | null;
  scaleType: LyraChartScaleType;
  annotations: readonly LyraChartAnnotation[];
  plugins: readonly LyraChartPlugin[];
  valueFormatter?: LyraChartValueFormatter | undefined;
  y2ValueFormatter?: LyraChartValueFormatter | undefined;
  formatter?: LyraChartFormatter;
  tooltipTitleFormatter?: LyraChartTooltipGroupFormatter | undefined;
  tooltipFooterFormatter?: LyraChartTooltipGroupFormatter;
  area: boolean;
  zoomable: boolean;
  zoomAxis: LyraChartZoomAxis;
  zoomLimits?: LyraChartZoomLimits;
  xLabel: string | null;
  yLabel: string | null;
  y2Label: string | null;
  withoutZeroBaseline: boolean;
  withoutAnimation: boolean;
  withoutTooltip: boolean;
  dataLabels: boolean;
  stackTotals: boolean;
  config: LyraChartConfiguration | undefined;
  chart?: LyraChartInstance;
  syncGroup: string;
}
