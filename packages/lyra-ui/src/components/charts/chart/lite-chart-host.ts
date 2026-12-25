import type { LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
import type { LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
import type { LyraChartGrid } from './chart-axis-options.js';
import type { LyraChartAnnotation } from './chart-types.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import type { LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
import type { LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import type { LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraCsvTextOptions } from '../../../internal/csv.js';
import type { LyraChartDatumActivateDetail, LyraChartFormatter, LyraChartLegendDisplay } from './chart-host.js';
import type { LyraNumericTypedArray } from './chart-series-bounds.js';

export type LyraLiteChartNullStyle = 'skip' | 'gap-mark';

/** Rendering backend for `<lr-lite-chart>`: `'auto'` switches dense cartesian/scatter plots to Canvas 2D. */
export type LyraLiteChartRenderer = 'auto' | 'svg' | 'canvas';

/** Accepted series numeric storage: boxed array or zero-copy typed array (`NaN` represents missing). */
export type LyraLiteChartNumericData = readonly (number | null)[] | LyraNumericTypedArray;

/** Detail of `lr-zoom`: whether a category window is applied and, when it is, its inclusive original
 *  category indexes. Same shape as `lr-chart`'s category zoom detail. */
export interface LyraLiteChartZoomDetail {
  readonly zoomed: boolean;
  readonly range?: LyraChartCategoryRange;
}

/** A resting x window of the newest `last` categories; it slides as categories are appended. */
export interface LyraLiteChartLastWindow {
  readonly last: number;
}

/** `defaultWindow`: the newest `{ last }` categories, or a fixed inclusive category range. */
export type LyraLiteChartDefaultWindow = LyraLiteChartLastWindow | LyraChartCategoryRange;

/** `[seriesId, color]` pairs for prepared series. */
export type LyraLiteChartSeriesColors = readonly (readonly [seriesId: string, color: string])[];

export interface LyraLiteChartPoint {
  readonly x: number;
  readonly y: number;
  /** Optional per-point label used in tooltips, accessible names, and data alternatives. */
  readonly label?: string;
  /** Optional point radius in px for `type="scatter"`. */
  readonly r?: number;
  /** Optional CSS color override for this point. */
  readonly color?: string;
}

export interface LyraLiteChartSeries {
  /** Overrides the chart's missing-value display for this series. */
  readonly nullStyle?: LyraLiteChartNullStyle;
  readonly label: string;
  readonly data: LyraLiteChartNumericData;
  /** Numeric `{ x, y }` coordinates for `type="scatter"`. When omitted on a scatter chart, `data`
   *  values are plotted against numeric `labels` or zero-based indexes. */
  readonly points?: readonly LyraLiteChartPoint[];
  /** A CSS color. Invalid values and `url()` paint servers fall back to the semantic categorical
   *  color keyed by dataset index. */
  readonly color?: string;
  /** Bar or slice colors in category order. Unspecified slices use the series color or the category palette. */
  readonly colors?: readonly string[];
  /** Set false to omit this series from the built-in legend while keeping its marks painted. */
  readonly legend?: boolean;
  /** Collapse series sharing the same non-empty group label into one legend entry. */
  readonly legendGroup?: string;
  /** Dashes a line series' stroke (`true` draws `'6 4'`, or a custom positive dash array). */
  readonly dash?: boolean | readonly number[];
}

/** The activation target for categorical bar charts. */
export type LyraLiteChartBarInteraction = 'point' | 'category';

/** Identifies the activated category in the chart's displayed data. */
export interface LyraLiteChartCategoryActivateDetail {
  readonly index: number;
  readonly label: string;
}

export type LyraLiteChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter';

/** Axis scale for numeric scatter axes (`'linear'` or `'logarithmic'`). */
export type LyraLiteChartAxisScale = 'linear' | 'logarithmic';

/** Position of categorical line points along the plot's horizontal axis. */
export type LyraLiteChartCategoryAlignment = 'band' | 'edge';

/** `'linear'` (default) maps a value via the standard `niceDomain`-based fraction; `'sqrt'`
 *  (`type="bar"` only) compresses bar heights via `Math.sqrt(value / domainMax)`; `'logarithmic'`
 *  maps bars, line points and gridlines onto a base-10 axis. See the `scaleType` property's own doc
 *  comment below for the full rationale. */
export type LyraLiteChartScale = 'linear' | 'sqrt' | 'logarithmic';

/**
 * `'fit'` (default) squeezes the whole plot into the measured host width,
 * exactly as this component always behaved. `'scroll'` gives every bar a
 * fixed `barWidth` instead and lets the plot's content width exceed the
 * host's, making the host horizontally scrollable.
 */
export type LyraLiteChartLayout = 'fit' | 'scroll';

/** `exportData()` formats: spreadsheet-safe CSV, the serialized SVG markup, or a PNG data URL. */
export type LyraLiteChartExportFormat = 'csv' | 'svg' | 'png';

/** `lr-data-view`'s `exportData()` options: the shared CSV text options plus the SVG
 *  serialization mode (`lr-lite-chart` exposes the standalone form as `exportStandaloneSvg()`). */
export interface LyraLiteChartExportOptions extends LyraCsvTextOptions {
  /** `'svg'` only. `true` returns a standalone SVG document that renders the same in isolation:
   *  the live computed paint (fill, stroke, opacity, stroke width and dashes) and typography (font
   *  family, size, weight, text fill and anchor) are written onto every element as concrete
   *  presentation attributes, `style` attributes and their `var()` references are dropped, and the
   *  root carries `xmlns`, its rendered `width`/`height` and a `viewBox`. Defaults to `false`: the
   *  raw rendered markup, which keeps token references and depends on the component stylesheet. */
  readonly standalone?: boolean | undefined;
}

export type LyraLiteChartTableCellKind = 'value' | 'total';

/** Identifies the accessible-table cell being formatted. A total has no owning dataset/series,
 *  so `datasetIndex` and `seriesLabel` are `null` for `kind: 'total'`. */
export interface LyraLiteChartTableCellContext {
  kind: LyraLiteChartTableCellKind;
  datasetIndex: number | null;
  index: number;
  label: string;
  seriesLabel: string | null;
}

/** Formats one finite numeric value in the built-in multi-series accessible table. */
export type LyraLiteChartTableCellFormatter = (
  value: number,
  context: LyraLiteChartTableCellContext,
) => string;

export interface LyraLiteChartEventMap {
  'lr-category-activate': CustomEvent<LyraLiteChartCategoryActivateDetail>;
  'lr-legend-visibility-change-request': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  'lr-legend-visibility-change': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  'lr-source-point-select': CustomEvent<LyraChartSourcePointSelectDetail>;
  'lr-source-category-select': CustomEvent<LyraChartSourceCategorySelectDetail>;
  'lr-datum-activate': CustomEvent<
    LyraChartDatumActivateDetail<'bar' | 'point' | 'slice', number | null>
  >;
  /** A bar/point was activated by pointer or keyboard. */
  'lr-point-activate': CustomEvent<{
    datasetIndex: number;
    index: number;
    label: string | undefined;
    value: number | null;
  }>;
  /** Cancelable: a user zoom or reset proposes a new category window. */
  'lr-zoom': CustomEvent<LyraLiteChartZoomDetail>;
}

/** Public inputs read by the chart controllers. */
export interface LiteChartHost extends LyraElement<LyraLiteChartEventMap> {
  type: LyraLiteChartType;
  seriesColors: LyraLiteChartSeriesColors;
  timeComparison?: LyraLiteChartTimeComparison;
  categoryBands: readonly LyraLiteChartCategoryBand[];
  annotations: readonly LyraChartAnnotation[];
  missingCategories: readonly (number | string)[];
  labels: readonly string[];
  maxRecords: number;
  datasets: readonly LyraLiteChartSeries[];
  hiddenDatasets?: readonly number[];
  xLabel: string;
  yLabel: string;
  withoutZeroBaseline: boolean;
  barInteraction: LyraLiteChartBarInteraction;
  categoryText?: (label: string, index: number) => string;
  stacked: boolean;
  tickFormat?: (value: number) => string;
  tableCellFormatter?: LyraLiteChartTableCellFormatter;
  formatter?: LyraChartFormatter | undefined;
  tableTotals: boolean;
  layout: LyraLiteChartLayout;
  maxLabels?: number | 'auto';
  barX?: ((index: number) => number) | undefined;
  categoryAlignment?: LyraLiteChartCategoryAlignment | undefined;
  pointText?: (label: string, value: number, datasetIndex: number) => string;
  axisLabelText?: ((
    label: string,
    index: number,
  ) => string | null) | undefined;
  roundedBars: boolean;
  nullStyle: LyraLiteChartNullStyle;
  skipZero: boolean;
  timeAxis?: LyraChartTimeUnit;
  timeZone: string;
  scaleType: LyraLiteChartScale;
  xScale: LyraLiteChartAxisScale;
  yScale?: LyraLiteChartScale;
  maxBarWidth?: number;
  reverseCategories: boolean;
  withoutValueAxis: boolean;
  axes: LyraChartGrid;
  grid: LyraChartGrid;
  selectedIndices: readonly number[];
  zoomable: boolean;
  xRange: LyraChartCategoryRange | null;
  defaultWindow: LyraLiteChartDefaultWindow | null;
  followLatest: boolean;
  withOverview: boolean;
  resetZoom(): void;
  legendDisplay: LyraChartLegendDisplay;
  legendText?: (label: string, datasetIndex: number) => string;
  syncGroup: string;
  withoutTooltip: boolean;
  renderer: LyraLiteChartRenderer;
  canvasThreshold: number;
}

export interface LiteChartPlotMetrics {
  readonly tickSize: number;
  readonly tickFont: string;
  readonly titleSize: number;
  readonly plotPadInline: number;
  readonly maxBarWidth: number | undefined;
}
