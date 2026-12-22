import type { LyraVariant } from '../../../internal/variants.js';

export interface LyraChartPoint {
  readonly x: number;
  readonly y: number;
  /** Bubble radius. Ignored by chart types that do not consume a radius. */
  readonly r?: number;
  /**
   * Optional caller-owned primitive identity retained by activation events. Objects, symbols,
   * and non-finite numbers are ignored so event payloads remain bounded and descriptor-safe.
   */
  readonly id?: string | number;
  /**
   * Caller-owned per-point label retained verbatim by events/export and interpolated into the
   * localized whole-point message used by descriptions, tables, and keyboard announcements.
   */
  readonly label?: string;
  /**
   * Finite numeric third variable. `<lr-scatter-chart>` maps it through its opt-in `color-scale`
   * ramp; when present it is also carried into the tooltip, data table, keyboard announcement and
   * a `<series> color` CSV column. Non-finite values are ignored.
   */
  readonly colorValue?: number;
}

export type LyraChartZoomAxis = 'x' | 'y' | 'xy';

/** Gesture bounds in axis units. Omitted sides use the original scale extent. */
export interface LyraChartZoomLimits {
  readonly x?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
  readonly y?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
}

export interface LyraChartBandPoint {
  readonly x: number;
  readonly lower: number | null;
  readonly upper: number | null;
}

/** Per-corner or uniform bar border radius in pixels. */
export type LyraChartBorderRadius =
  | number
  | {
      readonly topLeft?: number;
      readonly topRight?: number;
      readonly bottomLeft?: number;
      readonly bottomRight?: number;
    };

export interface LyraChartSeries {
  readonly label: string;
  readonly data?: readonly (number | null)[];
  readonly points?: readonly LyraChartPoint[];
  /** Ordered numeric-x bounds for a band on a scatter or line chart. Missing endpoints interrupt the fill. */
  readonly bandPoints?: readonly LyraChartBandPoint[];
  /** Set false for a painted helper omitted from the legend, data table and accessible summary. */
  readonly legend?: boolean;
  /**
   * Set false so automatic linear axis bounds ignore this series: a fitted curve, band or reference
   * marker still paints (clipped to the plot area) without stretching the axes past the remaining
   * visible series. Explicit `min`/`max` still win; an axis whose visible series all opt out keeps
   * its full extent. Logarithmic and category axes are unaffected.
   */
  readonly fitAxes?: boolean;
  readonly color?: string | readonly string[];
  readonly fill?: boolean;
  readonly width?: number;
  /** Uniform or per-corner corner radius in CSS pixels for bar series. */
  readonly borderRadius?: LyraChartBorderRadius;
  /** Maximum bar thickness in CSS pixels for bar series. */
  readonly maxBarThickness?: number;
  /**
   * Dashes a line-type series' stroke. `true` draws the default `[4, 4]` dash; an array is a
   * custom canvas `setLineDash()` pattern in CSS pixels (`[8, 3, 2, 3]` for dash-dot), copied on
   * admission. An empty array draws solid; an array with a negative or non-finite entry, or with
   * more than 16 entries, falls back to the default dash. An authored dash wins over the
   * forced-colors dash cycle.
   */
  readonly dash?: boolean | readonly number[];
  readonly noTooltip?: boolean;
  readonly axis?: 'y' | 'y2';
  /**
   * Chart.js dataset `stack` group id. Series sharing the same `stack` value on the same axis
   * accumulate into one stack; a different id starts an independent stack that Chart.js draws
   * side by side with the first on that same (stacked) axis. Omitted series default to Chart.js's
   * own ungrouped stack. Only meaningful on
   * an axis that is actually stacked -- see `LyraChart.stacked`/`LyraChart.stackedAxes`.
   */
  readonly stack?: string;
  readonly pointColors?: readonly string[];
  /**
   * Per-point radius. A single number applies to every point; an array (matching `data`'s
   * length) sets each point independently — passed straight through to Chart.js, which
   * supports both natively.
   */
  readonly pointRadius?: number | readonly number[];
  /**
   * Per-segment (the line between two consecutive points) border color, indexed by the
   * *starting* point of each segment — e.g. `['red', 'green']` on 3 points colors the first
   * segment red and the second green. Wired to Chart.js's `segment.borderColor`, and cycled
   * when shorter than the segment count. Sampled segments retain the original source starting
   * point's palette index. Only meaningful for line-type series.
   */
  readonly segmentColors?: readonly string[];
  /**
   * Per-series renderer. `'line'`/`'bar'` override the chart type for a mixed chart. `'band'`
   * draws a filled range between `lower` and `upper` (a confidence interval or percentile
   * envelope) beneath every line, on `line` and `bar` charts; `data` is then ignored. The fill uses
   * the series color at `--lr-chart-band-opacity`, and the tooltip, legend swatch, generated data
   * table, keyboard announcement and CSV export carry both bounds.
   */
  readonly type?: 'line' | 'bar' | 'band';
  /**
   * Lower bound per category for a `type: 'band'` series. `lower` and `upper` are clamped to the
   * shorter of the two (with a development warning); a row missing either bound is a gap, and a
   * row whose bounds are reversed is reordered.
   */
  readonly lower?: readonly (number | null)[];
  /** Upper bound per category for a `type: 'band'` series; see `lower`. */
  readonly upper?: readonly (number | null)[];
  /**
   * Fill alpha (0-1) of this `type: 'band'` series and its legend swatch, overriding the shared
   * `--lr-chart-band-opacity` for this band alone. Values outside 0-1 clamp; a non-finite value
   * is ignored. Ignored by every other series type.
   */
  readonly bandOpacity?: number;
}


export type LyraChartIndexAxis = 'x' | 'y';

/**
 * One declarative chart annotation: a reference line (`value`) or a shaded band (`from`/`to`) on
 * the named axis.
 *
 * `value` and `from`/`to` are mutually exclusive; an entry supplying neither, or non-finite
 * numbers, is dropped rather than handed to Chart.js, where it would silently render nothing or
 * throw. `axis` defaults to `'y'`, the value axis for the common threshold case.
 */
export interface LyraChartAnnotation {
  readonly axis?: LyraChartIndexAxis | undefined;
  readonly value?: number | undefined;
  readonly from?: number | undefined;
  readonly to?: number | undefined;
  readonly label?: string | undefined;
  readonly tone?: LyraVariant | undefined;
}

/** A Chart.js-compatible plugin shape without making `chart.js` a type dependency for consumers. */
export interface LyraChartPlugin {
  readonly id: string;
}

/** Dataset configuration accepted by the raw `config` passthrough. */
export interface LyraChartDatasetConfiguration {
  type?: string | undefined;
  label?: unknown;
  data?: unknown[] | undefined;
  hidden?: boolean | undefined;
  axis?: string | undefined;
  yAxisID?: string | undefined;
  stack?: string | undefined;
  noTooltip?: boolean | undefined;
  fill?: unknown;
  backgroundColor?: unknown;
  borderColor?: unknown;
  borderRadius?: unknown;
  borderWidth?: unknown;
  maxBarThickness?: number | undefined;
  borderDash?: unknown;
  color?: unknown;
  pointStyle?: unknown;
  pointBackgroundColor?: unknown;
  pointRadius?: unknown;
  segment?: unknown;
}

/** Data block accepted by the raw `config` passthrough. */
export interface LyraChartDataConfiguration {
  labels?: unknown[] | undefined;
  datasets?: LyraChartDatasetConfiguration[] | undefined;
}

/**
 * Peer-neutral structural configuration accepted by `LyraChart.config`.
 * Install `chart.js` and use its own `ChartConfiguration` type when stricter
 * controller-specific checking is useful; that type remains structurally
 * assignable to this passthrough surface.
 */
export interface LyraChartConfiguration {
  type?: string | undefined;
  data?: LyraChartDataConfiguration | undefined;
  options?: object | undefined;
  plugins?: LyraChartPlugin[] | undefined;
}

export interface LyraChartArea {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** A single Chart.js hit-test result, as returned by `LyraChartInstance.getElementsAtEventForMode()`.
 *  Exported so the documented `LyraChartInstance` reference (`llms/charts/exported-typescript-contracts.md`) names a real,
 *  importable symbol instead of an inaccessible internal interface. */
export interface ChartHit {
  datasetIndex: number;
  index: number;
}

/** Structural shape of a live Chart.js instance, without imposing `chart.js` as a type dependency
 *  on consumers. Exported so `LyraChartInstance`'s documented `extends RuntimeChart` reference
 *  names a real, importable symbol. */
export interface RuntimeChart {
  render?(): void;
  data: {
    labels?: unknown[];
    datasets: LyraChartDatasetConfiguration[];
  };
  options: Record<string, unknown>;
  config: { type?: unknown };
  legend?: unknown;
  chartArea?: LyraChartArea;
  destroy(): void;
  update(mode?: string): void;
  toBase64Image?(): string;
  getElementsAtEventForMode(
    event: Event,
    mode: string,
    options: Record<string, unknown>,
    useFinalPosition: boolean
  ): ChartHit[];
  getDatasetMeta?(index: number): { hidden: boolean | null };
  isDatasetVisible(index: number): boolean;
  setDatasetVisibility(index: number, visible: boolean): void;
  getDataVisibility?(index: number): boolean;
  toggleDataVisibility?(index: number): void;
  getZoomedScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
  zoomScale?(id: string, range: { min: number; max: number }, mode?: string): void;
}

/** Public structural view of the current Chart.js instance, without imposing `chart.js` as a
 * type dependency on consumers. The value is `undefined` before the peer loads and after the
 * component disconnects. */
export interface LyraChartInstance extends RuntimeChart {}
