export type {} from '../../utility/live-region/live-region.class.js';
import { guard } from 'lit/directives/guard.js';
import { nearestTimeSample, timeBandPath, type LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
export type { LyraLiteChartTimeComparison, LyraLiteChartTimeReading } from './lite-chart-time-comparison.js';
import { calendarTicks, resolveChartTimeZone, type LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
export type { LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import { planLiteChartAnnotationLabels, renderLiteChartAnnotations } from './lite-chart-annotations.js';
import { projectChartAnnotations } from './chart-input-projection.js';
import type { LyraChartAnnotation } from './chart-types.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import { polarBoundaries, polarSampleRows, polarSector } from './lite-chart-polar.js';
import { categoryBandLabelPrefix, categoryBandLabelX, categoryBandName, renderCategoryBands, resolveCategoryBands, resolveMissingCategories, sampledPosition, type LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
export type { LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
import { emitPreparedSourceSelection, legendVisibilityDetail, normalizeHiddenDatasets, proposeLegendToggle, type LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import { tag } from '../../../internal/prefix.js';
import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { syncChartHeight } from './chart-surface-shared.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { isSvgElement } from '../../../internal/dom-guards.js';
import { niceStep } from '../../../internal/chart-ticks.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { SourceRequestController } from '../../../internal/source-request-controller.js';
import { prepareChartModel, revealPreparedSourcePoint, type PreparedChartModel, type LyraChartPreparedData, type LyraChartSourcePointSelectDetail, type LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
export type { LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import type { ChartSyncPresentation } from './chart-sync.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { chartDataTableVisible, hasSlottedChartDataTable, hasArraySeriesData } from './chart-data-table.js';
import { collectionSupport, collectionTruncationWarningKey, snapshotPublicCollection, type PublicCollectionSnapshotOptions } from '../../../internal/collection-snapshot.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { boundChartSeriesValues, chartSeriesExtent, chartSeriesValueLimit, LONG_CHART_SNAPSHOT_CEILINGS } from './chart-series-bounds.js';
import { getRegisteredLyraLocaleKeys } from '../../../internal/localization-runtime.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import {
  html,
  svg,
  nothing,
  type ComplexAttributeConverter,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { getDateTimeFormat, getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { callerFormatterCell, callerFormatterResult, callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { isEditableKeyEventTarget } from '../../../internal/hotkey.js';
import { decimalPlaces, finiteAdd, finiteCount, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import { PngSnapshotController, type LyraChartSnapshotOptions, type SnapshotLegendCompositor } from '../../../internal/png-snapshot.js';
export type { LyraChartSnapshotOptions } from '../../../internal/png-snapshot.js';
import { paintSvgToCanvas, rasterizeSvgPng, svgRasterBox, svgRasterSupported } from '../../../internal/svg-raster.js';
import { serializeStandaloneSvg } from '../../../internal/svg-standalone.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { styles } from './lite-chart.styles.js';
import { loadingBlockStyles } from '../../../internal/loading-block.styles.js';
import {
  bidiStyles,
  type ChartTextDirection,
  isolateHtml,
  isolatedMessage,
  type IsolatableMessage,
} from './chart-bidi.js';
import {
  forcedColorEncoding,
  forcedColorsActive,
  type ForcedColorEncodingName,
  renderForcedColorPattern,
} from './chart-forced-colors.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import {
  MAX_LITE_CHART_RECORDS,
  MAX_RENDERED_CHART_RECORDS,
  sampleChartTableIndexes,
  normalizeChartRecordLimit,
} from './chart-table-sampling.js';
import {
  chartChromeLegendPlacement,
  normalizeChartChromeLegendPosition,
  type LyraChartChromeLegendPosition,
} from './chart-chrome.js';
import {
  categoryLabelGrowth,
  hasCategoryLabelText,
  sparseCategoryLabelExtent,
  visibleCategoryLabelIndexes,
  widestEstimatedCategoryLabel,
  type CategoryLabelSelectionBounds,
} from './lite-chart-axis-layout.js';
import type {
  LyraChartDatumActivateDetail,
  LyraChartFormatter,
} from './chart.class.js';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointCoordinates, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_liteChartBarLabel, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartInputLimitFirst, LYRA_DEFAULT_liteChartInputLimitLast, LYRA_DEFAULT_liteChartMarkSummary, LYRA_DEFAULT_liteChartOverviewEnd, LYRA_DEFAULT_liteChartOverviewStart, LYRA_DEFAULT_liteChartOverviewWindow, LYRA_DEFAULT_liteChartZoomRange, LYRA_DEFAULT_liteChartZoomReset, LYRA_DEFAULT_liteChartZoomSampled, LYRA_DEFAULT_liteChartZoomSelection } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const markKeys = ['xRange', 'defaultWindow', 'timeComparison', 'timeAxis', 'barInteraction', 'missingCategories', 'hiddenDatasets', 'type', 'labels', 'datasets', 'skipZero', 'maxRecords', 'plotWidth', 'layout'];
const syncKeys = ['xRange', 'defaultWindow', 'withoutTooltip', 'missingCategories', 'categoryBands', 'hiddenDatasets', 'nullStyle', 'datasets', 'labels', 'type', 'skipZero', 'layout', 'maxRecords', 'preparedData', 'preparedView', 'loading'];
const nonGeometryKeys = new Set<PropertyKey>(['pendingZoom', 'selectedIndices', 'dataTableExpandedOverride', 'withDataTable', 'dataTableToggle', 'description', 'label']);
const preparedDataKeys = new Set<PropertyKey>(['preparedData', 'type', 'maxRecords', 'stacked']);
const liteTableKeys = new Set<PropertyKey>(['xRange', 'defaultWindow', 'missingCategories', 'categoryBands', 'hiddenDatasets',
      'preparedData', 'preparedView', 'labels', 'datasets', 'type', 'stacked', 'tableTotals', 'formatter', 'tableCellFormatter',
      'pointText', 'skipZero', 'nullStyle', 'maxRecords', 'plotWidth', 'layout', 'locale', 'lang', 'dir', 'strings',
      'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride',
    ]);
const liteActivationKeys = new Set<PropertyKey>(['barInteraction', 'missingCategories', 'hiddenDatasets', 'datasets', 'labels', 'preparedData', 'preparedView', 'type', 'maxRecords', 'stacked']);

export type LyraLiteChartNullStyle = 'skip' | 'gap-mark';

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

/** Horizontal pointer travel, in CSS pixels, before a press on the plot becomes a zoom selection. */
const ZOOM_DRAG_THRESHOLD = 4;
/** Sparkline buckets drawn in the overview strip; longer series keep each bucket's extremes. */
const OVERVIEW_BUCKETS = 256;

type ZoomSpan = { start: number; end: number };
type OverviewControl = 'start' | 'end' | 'window';

/** `[seriesId, color]` pairs for prepared series. */
export type LyraLiteChartSeriesColors = readonly (readonly [seriesId: string, color: string])[];

export interface LyraLiteChartSeries {
  /** Overrides the chart's missing-value display for this series. */
  readonly nullStyle?: LyraLiteChartNullStyle;
  readonly label: string;
  readonly data: readonly (number | null)[];
  /** A CSS color. Invalid values and `url()` paint servers fall back to the semantic categorical
   *  color keyed by dataset index. */
  readonly color?: string;
  /** Bar or slice colors in category order. Unspecified slices use the series color or the category palette. */
  readonly colors?: readonly string[];
}

function isLiteChartSeries(value: unknown): value is LyraLiteChartSeries {
  return hasArraySeriesData(value);
}

/** `value` is a snapshotPublicCollection() result: a frozen plain array when it is an array. */
function normalizeLiteChartSeries(value: unknown): readonly LyraLiteChartSeries[] {
  return Object.freeze(Array.isArray(value) ? value.filter(isLiteChartSeries) : []);
}

/** The activation target for categorical bar charts. */
export type LyraLiteChartBarInteraction = 'point' | 'category';

/** Identifies the activated category in the chart's displayed data. */
export interface LyraLiteChartCategoryActivateDetail {
  readonly index: number;
  readonly label: string;
}

export type LyraLiteChartType = 'bar' | 'line' | 'pie' | 'doughnut';

/** Position of categorical line points along the plot's horizontal axis. */
export type LyraLiteChartCategoryAlignment = 'band' | 'edge';

function normalizeLiteChartType(value: unknown): LyraLiteChartType {
  return value === 'line' || value === 'pie' || value === 'doughnut' ? value : 'bar';
}

/** `type="bar"` only: `'linear'` (default) maps a bar's value to height via the standard
 *  `niceDomain`-based fraction; `'sqrt'` compresses via `Math.sqrt(value / domainMax)`. See the
 *  `scale` property's own doc comment below for the full rationale. */
export type LyraLiteChartScale = 'linear' | 'sqrt' | 'logarithmic';

/**
 * `'fit'` (default) squeezes the whole plot into the measured host width,
 * exactly as this component always behaved. `'scroll'` gives every bar a
 * fixed `barWidth` instead and lets the plot's content width exceed the
 * host's, making the host horizontally scrollable.
 */
export type LyraLiteChartLayout = 'fit' | 'scroll';

const LITE_CHART_LAYOUT = literalSetConverter<LyraLiteChartLayout>(['fit', 'scroll'], 'fit');

/** Numeric chart extents may opt into the component's deterministic label-width estimator. */
const autoNumberConverter: ComplexAttributeConverter<number | 'auto' | undefined> = {
  fromAttribute: (value) => {
    if (value === null) return undefined;
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return trimmed.toLowerCase() === 'auto' ? 'auto' : Number(trimmed);
  },
};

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

// The semantic variables are resolved by SVG/CSS at paint time, so changing a
// theme or color-scheme does not require a second JS-side draw pass.
const DEFAULT_PALETTE = [
  'var(--lr-chart-color-1, var(--lr-color-chart-1))',
  'var(--lr-chart-color-2, var(--lr-color-chart-2))',
  'var(--lr-chart-color-3, var(--lr-color-chart-3))',
  'var(--lr-chart-color-4, var(--lr-color-chart-4))',
  'var(--lr-chart-color-5, var(--lr-color-chart-5))',
  'var(--lr-chart-color-6, var(--lr-color-chart-6))',
  'var(--lr-chart-color-7, var(--lr-color-chart-7))',
  'var(--lr-chart-color-8, var(--lr-color-chart-8))',
];

const PAD_LEFT = 36;
const PAD_RIGHT = 8;
const PAD_TOP = 8;
/** Rows reserved above the plot for labelled x-axis annotations before labels share a row. */
const MAX_ANNOTATION_LABEL_ROWS = 3;
const DEFAULT_TICK_SIZE = 10;
const DEFAULT_TITLE_SIZE = 12;
const TICK_COUNT = 4;
const BAR_GROUP_GAP = 0.2; // fraction of a category slot left as gap between categories
const BAR_GAP = 0.08; // fraction of a category slot left as gap between grouped bars
const BAR_CORNER_RADIUS = 4; // px, used only when roundedBars is true
const APPROX_LABEL_CHARACTER_WIDTH = 7;
/** Breathing room included when automatic x-axis density estimates a label's required lane. */
const AUTO_CATEGORY_LABEL_INSET = 10;
/** A value tick sits six pixels off the plot; the remaining inset absorbs font-width variance. */
const VALUE_AXIS_TICK_OFFSET = 6;
const AUTO_VALUE_AXIS_SAFETY_INSET = 8;
/** Bounds automatic value-axis growth without weakening an explicit numeric request. */
const MAX_AUTO_VALUE_AXIS_GUTTER = 240;
const MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION = 0.4;
/** A practical ceiling that keeps scroll-mode SVG/CSS geometry finite even for hostile inputs. */
const MAX_SCROLL_CONTENT_WIDTH = 1_000_000;
const CATEGORY_LABEL_SELECTION_BOUNDS: CategoryLabelSelectionBounds = Object.freeze({
  characterWidth: APPROX_LABEL_CHARACTER_WIDTH,
  laneInset: AUTO_CATEGORY_LABEL_INSET,
  maxContentWidth: MAX_SCROLL_CONTENT_WIDTH,
  maxRenderedRecords: MAX_RENDERED_CHART_RECORDS,
});

/** One measuring context per owner document, whose fonts decide the widths. A missing context is
 *  never cached, so a first call without a document or canvas does not disable later measurement. */
const tickMeasureContexts = new WeakMap<Document, CanvasRenderingContext2D>();

function tickMeasureContext(ownerDocument: Document | undefined): CanvasRenderingContext2D | undefined {
  if (!ownerDocument) return undefined;
  const cached = tickMeasureContexts.get(ownerDocument);
  if (cached) return cached;
  try {
    const context = ownerDocument.createElement('canvas').getContext('2d');
    if (!context) return undefined;
    tickMeasureContexts.set(ownerDocument, context);
    return context;
  } catch {
    return undefined;
  }
}

/**
 * The rendered width of a value-axis tick label in `font`, measured with the 2D canvas
 * context of `ownerDocument`. Without a canvas (server rendering, or a browser that refuses one) it falls back to a
 * per-glyph estimate of about 0.6em (1em for wide CJK-range glyphs).
 */
function measureTickLabel(label: string, font: string, fontSize: number, ownerDocument: Document | undefined): number {
  const context = tickMeasureContext(ownerDocument);
  if (context) {
    // An unparsable font string is ignored by the canvas; start from a known font so a previous
    // chart's font never leaks into this measurement.
    context.font = `${fontSize}px sans-serif`;
    context.font = font;
    const width = context.measureText(label).width;
    if (Number.isFinite(width)) return width;
  }
  let width = 0;
  for (const glyph of label) {
    width += (glyph.codePointAt(0)! >= 0x2e80 ? 1 : 0.6) * fontSize;
  }
  return width;
}

/**
 * Position of `value` on a base-10 logarithmic value axis spanning `lo`..`hi`, as a `[0, 1]`
 * fraction.
 *
 * A log axis cannot place zero or a negative (`log(0)` is `-Infinity`), so the domain floor is the
 * smallest positive bound available and anything at or below it pins to `0` rather than flying off
 * the plot -- the SVG renderer has no Chart.js-style "drop the point" behavior to fall back on, and
 * an -Infinity coordinate would blank the whole series. Degenerate domains fall back to the linear
 * fraction, so a mis-set axis degrades instead of producing NaN geometry.
 */
function logDomainFraction(value: number, lo: number, hi: number): number {
  const top = Math.max(hi, 0);
  if (!Number.isFinite(top) || top <= 0) return domainFraction(value, lo, hi);
  // The only caller passes logDomainFloor(), which always resolves a positive floor.
  const bottom = lo;
  if (!Number.isFinite(bottom) || bottom <= 0 || bottom >= top) {
    return domainFraction(value, lo, hi);
  }
  if (!Number.isFinite(value) || value <= bottom) return 0;
  if (value >= top) return 1;
  // Nearby endpoints can have identical rounded logarithms. Relative differences retain their
  // significant bits, while log1p keeps the logarithm accurate for a narrow domain.
  const relativeSpan = (top - bottom) / bottom;
  const fraction = relativeSpan <= 1
    ? Math.log1p((value - bottom) / bottom) / Math.log1p(relativeSpan)
    : (Math.log10(value) - Math.log10(bottom)) / (Math.log10(top) - Math.log10(bottom));
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
}

/**
 * The power of ten strictly below a positive `value` (one more decade down when `value` is itself
 * a power of ten). Values too close to the subnormal range to have a representable lower decade
 * keep `value` itself, the previous floor.
 */
function decadeBelow(value: number): number {
  let floor = 10 ** Math.floor(Math.log10(value));
  if (floor >= value) floor /= 10;
  return Number.isFinite(floor) && floor > 0 && floor < value ? floor : value;
}

function domainFraction(value: number, lo: number, hi: number): number {
  const span = hi - lo;
  if (Number.isFinite(span) && span > 0) {
    return Math.min(1, Math.max(0, (value - lo) / span));
  }
  const scale = Math.max(Math.abs(value), Math.abs(lo), Math.abs(hi), 1);
  const scaledSpan = hi / scale - lo / scale;
  if (!Number.isFinite(scaledSpan) || scaledSpan <= 0) return 0;
  const fraction = (value / scale - lo / scale) / scaledSpan;
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
}

/**
 * Multiplying a decimal step back out leaves binary noise (3 * 0.1 is 0.30000000000000004). Snaps
 * a grid value to the decimal places the step itself carries, so a custom tick formatter receives
 * grid values.
 */
function snapToStep(value: number, step: number): number {
  const places = decimalPlaces(step);
  // toFixed supports at most 100 places. Clamping a smaller step to that precision would erase
  // the entire domain, so preserve its representable values instead.
  return Number.isFinite(step) && step > 0 && places <= 100
    ? Number(value.toFixed(places))
    : value;
}

function safeDomainTicks(lo: number, hi: number, count: number): number[] {
  const ticks: number[] = [];
  const total = Math.max(1, count);
  for (let index = 0; index <= total; index++) {
    const ratio = index / total;
    // No clean step exists on this fallback path; 15 significant digits still drop the binary
    // noise of the interpolation (0.3 * 0.75 is 0.22499999999999998).
    const value = index === 0 ? lo : index === total ? hi : Number((lo * (1 - ratio) + hi * ratio).toPrecision(15));
    if (Number.isFinite(value) && ticks.at(-1) !== value) ticks.push(value);
  }
  return ticks;
}

/** Readable positive ticks inside the unchanged logarithmic domain, including both bounds. */
function logarithmicTicks(lo: number, hi: number, count: number): number[] | undefined {
  if (!(lo > 0 && hi > lo) || !Number.isFinite(lo) || !Number.isFinite(hi)) return undefined;
  const start = Math.log10(lo);
  const end = Math.log10(hi);
  const span = end - start;
  if (!(span > 0)) return undefined;
  const decades = span >= 1;
  const step = decades ? Math.ceil(span / count) : niceStep(hi - lo, count);
  if (!Number.isFinite(step) || step <= 0) return [...new Set(safeDomainTicks(lo, hi, count))];
  const ticks = [lo];
  // Keep the first and last interior tick clear of the exact bounds as well as one another.
  const minimumGap = decades ? step / 2 : span / (count * 2);
  const first = Math.ceil((decades ? start : lo) / step);
  for (let index = 0; index <= count + 1; index++) {
    const value = decades ? 10 ** ((first + index) * step) : snapToStep((first + index) * step, step);
    if (!Number.isFinite(value) || value >= hi) break;
    if (value <= ticks.at(-1)!) continue;
    const logarithm = Math.log10(value);
    if (logarithm - Math.log10(ticks.at(-1)!) >= minimumGap && end - logarithm >= minimumGap) {
      ticks.push(value);
    }
  }
  ticks.push(hi);
  return ticks;
}

/** Nice-rounded [lo, hi, ticks[]] for an axis covering `dataLo..dataHi`. */
function niceDomain(dataLo: number, dataHi: number, beginAtZero: boolean, count: number) {
  let lo = beginAtZero ? Math.min(0, dataLo) : dataLo;
  let hi = beginAtZero ? Math.max(0, dataHi) : dataHi;
  if (lo === hi) {
    if (Math.abs(lo) <= Number.MAX_VALUE / 2 && lo - 1 !== lo && hi + 1 !== hi) {
      lo -= 1;
      hi += 1;
    } else {
      const pad = Math.max(1, Math.abs(lo) * 0.1);
      const nextLo = lo - pad;
      const nextHi = hi + pad;
      if (Number.isFinite(nextLo) && Number.isFinite(nextHi) && nextHi > nextLo) {
        lo = nextLo;
        hi = nextHi;
      } else {
        lo = lo > 0 ? lo / 2 : lo;
        hi = hi < 0 ? hi / 2 : hi;
      }
    }
  }
  const span = hi - lo;
  if (!Number.isFinite(span)) return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  const step = niceStep(span, count);
  if (!Number.isFinite(step) || step <= 0) {
    return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  }
  // Snapping the bounds too keeps a noisy upper bound from adding a duplicate last tick.
  const snap = (value: number): number => snapToStep(value, step);
  const roundedLo = snap(Math.floor(lo / step) * step);
  const roundedHi = snap(Math.ceil(hi / step) * step);
  // Floating-point multiplication can round an outward step back inside a narrow domain.
  if (Number.isFinite(roundedLo)) lo = Math.min(lo, roundedLo);
  if (Number.isFinite(roundedHi)) hi = Math.max(hi, roundedHi);
  const slots = Math.floor((hi - lo) / step);
  if (!Number.isFinite(slots) || slots < 0 || slots > 100) {
    return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  }
  const ticks: number[] = [];
  for (let index = 0; index <= slots; index++) {
    const value = snap(lo + index * step);
    if (Number.isFinite(value) && ticks.at(-1) !== value) ticks.push(value);
  }
  if (ticks.at(-1) !== hi) ticks.push(hi);
  return { lo, hi, ticks };
}

interface InteractiveMark {
  datasetIndex: number;
  index: number;
  label: string;
  value: number | null;
}

interface FormattedValueAxisTick {
  value: number;
  label: string;
}

interface LineHitPoint {
  datasetIndex: number;
  index: number;
  x: number;
  y: number;
}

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
/**
 * `<lr-lite-chart>` renders grouped or stacked bars, multi-series lines, and single-series
 * pie or doughnut charts in SVG with zero peer dependencies. Marks support pointer and keyboard
 * activation, native titles and positioned tooltips in a sync group.
 *
 * Because this renders real DOM (not canvas), it reuses `lr-chart`'s
 * `--lr-chart-*` theme tokens directly via CSS `var()` — no
 * `getComputedStyle()`-based re-theming step is needed the way `chart.class.ts`
 * needs one for its canvas.
 *
 * By default (`layout="fit"`) the plot always squeezes to the measured host
 * width. Three independent, opt-in escape hatches for dense/aligned data:
 * `layout="scroll"` (+ `barWidth`) gives every bar a fixed pixel width and
 * lets the plot overflow the host horizontally (scrollable) instead of
 * squeezing; `maxLabels` decimates which x-axis text labels render (bars
 * always still render) once there are more categories than that, with
 * `maxLabels="auto"` deriving the cap from the allocated plot width; and
 * `barX` lets a consumer hand in its own per-category x-coordinate function
 * — e.g. to pixel-align this chart's bars with a sibling `lr-heatmap`'s
 * calendar columns — overriding the internal slot math for both bars and
 * their labels. All three are additive and no-ops when left unset. For that
 * heatmap alignment, pair `barX` with `barSlotWidth` set to the heatmap's
 * cell pitch: it fixes the per-category slot (and so each bar's width) in the
 * default `layout="fit"` without making the plot overflow or scroll.
 *
 * Seven further additive, opt-in properties: `pointText` overrides the
 * per-bar/per-point `<title>` tooltip and accessible-name text (mirrors
 * `lr-heatmap`'s `cellText` hook), falling back to the built-in raw-value
 * template when unset; `roundedBars` draws bars as a rounded-top path
 * instead of a square-cornered rect; `skipZero` omits a bar entirely (not
 * just zero-height) for an exactly-`0` value; `valueAxisGutter`/`barGapRatio`
 * override the internal `PAD_LEFT`/`BAR_GROUP_GAP` layout constants, while
 * `valueAxisGutter="auto"` sizes the gutter from the rendered tick strings; `scale`
 * (`type="bar"` only) switches the bar-height mapping from the default
 * linear `niceDomain` fraction to a `Math.sqrt(value / domainMax)`
 * compression (mirroring `lr-heatmap`'s matrix-mode `sqrt` scale) so a
 * skewed dataset's smaller bars don't get washed out by one dominant value
 * — gridlines/tick labels stay on the linear domain regardless, only the bar
 * marks' own height changes, and `type="line"` ignores `scale` entirely; and
 * `withoutValueAxis` suppresses `renderGrid()`'s gridlines/tick labels altogether
 * (x-axis category labels, rendered separately, are unaffected). An eighth,
 * `legendText`, appends a formatter-supplied string after each series' label in the
 * built-in legend row (e.g. a value or share) — no-op while `withLegend` is unset, matching the
 * same fallback-to-unchanged convention as every other hook here. The built-in multi-series
 * accessible table can independently format its finite numeric cells through
 * `tableCellFormatter`; for a stacked bar chart, `tableTotals` adds an opt-in localized total
 * column. Both are no-ops when unset.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Two `lr-chart` surfaces have no counterpart here, deliberately: a per-series `stack` group id
 * and a per-axis `stackedAxes` override. This chart has exactly one value scale (no `y2`), so "an
 * unstacked overlay on a second axis" has no equivalent shape, and `stacked` already sums the
 * whole category into one segmented bar; a per-series stack-group id would need the bar-geometry
 * pass below to track independent running offsets per group instead of one per category. Tooltip
 * title/footer formatters are likewise absent: the default hover tooltip is a native SVG `<title>`
 * per mark (`pointText`), not a multi-item tooltip with separate regions for several datasets
 * sharing a hovered category.
 *
 * Prepared inputs replace legacy normalization with bounded whole-source summaries. Series use
 * original numeric x coordinates and original source indices, and reject stacking. Generated lists
 * and synchronous CSV/SVG export contain only the displayed summary/refinement. CSV keeps its
 * label/series columns and writes each independently indexed observation on its own row, with
 * original index and coordinates in the label. barX/barSlotWidth apply only to legacy/categories.
 *
 * `zoomable` opts bar and line charts with a category x axis into x zoom: drag across the plot
 * (touch drags horizontally, so vertical page scrolling keeps working) to select a category range
 * and release to zoom to it; or, from a focused mark, extend a selection with Shift+ArrowLeft/
 * ArrowRight (Shift+Home/End reach the window's ends) and press Enter to apply it. Double-click on
 * the plot, Escape or the `reset-zoom-button` restore the full range. The arrows follow the painted
 * order, which category plots keep left-to-right under RTL. `xRange` is the applied window in
 * original category indexes; assign it to set or restore the window programmatically (silently).
 * The marks, x labels, value axis, bands and the generated data table or list all follow the
 * window, and `zoom-range` states it. Pie, doughnut and prepared ordered series ignore zoom.
 * While zoomed, Shift+drag on the plot pans the window; at the first or last rendered mark,
 * ArrowLeft/ArrowRight pan it one category and Home/End pan it to the data's ends; `-` widens and
 * `+` narrows it by a factor of two. `defaultWindow` sets the resting window (`{ last: n }` or a
 * range) that `xRange = null`, reset, double-click and Escape show; `follow-latest` slides a window
 * ending on the newest category along with appended data. `with-overview` adds a strip under the
 * plot with a whole-range sparkline and start, window and end sliders. Either mode admits a long
 * history (200,000 labels and values per series; see `datasets`), reserves a row above the plot for
 * the reset control, and phrases a sampled window's notice as a zoom hint.
 *
 * @customElement lr-lite-chart
 * @event lr-category-activate - Pointer or keyboard activation of a bar category. Detail carries
 * its data index and original label. The application controls selection through selectedIndices.
 * @event lr-source-point-select - A prepared observation was activated; detail contains revision,
 * seriesId, sourceIndex and point { x, y }.
 * @event lr-source-category-select - A prepared category was activated; detail contains revision,
 * seriesId, categoryId, value and observationCount.
 * @event lr-legend-visibility-change-request - Cancelable legend proposal with datasetIndex, visible, and the complete hiddenDatasets snapshot.
 * @event lr-legend-visibility-change - An accepted user toggle committed that visibility snapshot. Programmatic writes are silent.
 * @event lr-datum-activate - Fired when a bar, point or slice is activated. The
 *   normalized detail includes `kind`, `datasetIndex`, `index`, `label`, and
 *   `value` across the chart family.
 * @event lr-point-activate - Fired when a bar, point or slice is activated (click, or
 *   Enter/Space while focused). `detail: { datasetIndex: number, index:
 *   number, label: string | undefined, value: number | null }` — same shape
 *   as `lr-chart`'s `lr-point-activate`.
 * @event lr-zoom - A user zoom, pan, step, overview change or reset proposes a new x window. `detail: { zoomed, range? }`, with
 *   `range: { startIndex, endIndex }` in inclusive original category indexes while zoomed (the
 *   same shape as `lr-chart`'s category zoom). Cancelable: `preventDefault()` keeps `xRange`
 *   unchanged so a controlling host can apply the window itself.
 * @csspart reset-zoom-button - The control that restores the full x range, shown while zoomed, in
 *   the row reserved above the plot.
 * @csspart zoom-selection - The decorative band over the category range being selected.
 * @csspart zoom-range - The sentence stating the zoomed window, in the data alternative.
 * @csspart overview - The `with-overview` strip under the plot.
 * @csspart overview-track - The decorative whole-range sparkline inside the overview.
 * @csspart overview-line - One series' sparkline path.
 * @csspart overview-window - The shown x window; a slider that pans it.
 * @csspart overview-handle - Either window-edge slider; also `overview-handle-start` or `overview-handle-end`.
 * @csspart overview-handle-start - The slider for the window's first category.
 * @csspart overview-handle-end - The slider for the window's last category.
 * @cssprop [--lr-lite-chart-overview-window-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] -
 *   Fill of the overview window.
 * @cssprop [--lr-lite-chart-overview-window-border-color=var(--lr-color-brand)] - Edge of the overview
 *   window and its handle grips.
 * @cssprop [--lr-lite-chart-overview-line-color=var(--lr-color-text-quiet)] - Overview sparkline stroke.
 * @cssprop [--lr-chart-reset-zoom-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of the reset-zoom button; shared with `lr-chart`.
 * @cssprop --lr-chart-reset-zoom-button-active-bg - Pressed background of the reset-zoom button;
 *   shared with `lr-chart`.
 * @cssprop [--lr-lite-chart-zoom-selection-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] -
 *   Fill of the zoom selection band.
 * @cssprop [--lr-lite-chart-zoom-selection-border-color=var(--lr-color-brand)] - Edge of the zoom
 *   selection band.
 * @csspart base - The host's flex layout wrapper.
 * @cssprop --lr-lite-chart-point-radius - Resting line point radius as a CSS length. Defaults to 4px.
 * @cssprop --lr-lite-chart-point-active-radius - Hovered, focused or selected point radius. Defaults to the resting radius.
 * @csspart loading - The decorative skeleton shown over the plot area while `loading` is set.
 * @csspart description - Accessible chart summary; also the visible prepared-input loading/error message.
 * @csspart error - The visible message shown when prepared chart data is unavailable or incompatible; it also carries `description`.
 * @csspart category-band - One accessible category annotation.
 * @csspart category-band-fill - The annotation rectangle.
 * @csspart category-band-edge - The start and end boundaries of an outlined category range.
 * @cssprop [--lr-chart-category-band-edge-color=var(--lr-color-text-quiet)] - Category boundary stroke.
 * @csspart category-band-label - The annotation's visible label.
 * @cssprop [--lr-chart-category-band-fill=var(--lr-color-brand-quiet)] - Default annotation color.
 * @csspart annotation - A labeled reference line or range on a cartesian axis.
 * @csspart grid-line - Each cartesian grid line.
 * @csspart axis-label - Each axis tick label.
 * @csspart axis-title - The x/y axis title text, when set.
 * @csspart bar - Each rectangular or rounded bar. Selected bars carry `data-selected`. The point
 *   or category button exposes `aria-pressed`. While `forced-colors: active` matches, its fill
 *   is a per-series SVG texture instead of a flat color, so series that collapse onto the same
 *   system color stay distinguishable.
 * @csspart slice - One keyboard-accessible pie or doughnut sector.
 * @csspart center - Content over the center of a pie or doughnut.
 * @slot center - Optional center label or value for pie and doughnut charts.
 * @csspart line - Each series' stroked line path (type="line"). While `forced-colors: active`
 *   matches, it carries a per-series `stroke-dasharray` for the same reason.
 * @csspart point - Each series' per-point keyboard target (type="line"). Carries
 *   `data-selected` and explicit `aria-pressed` state.
 * @csspart legend - The legend row, when `withLegend` is set.
 * @csspart legend-item - A series visibility button on Cartesian charts or a category button that focuses a slice.
 * @csspart legend-item-hidden - A legend button for a hidden series.
 * @csspart legend-swatch - Each legend entry's color swatch. While `forced-colors: active`
 *   matches, it carries a `data-encoding` attribute selecting the CSS texture that matches its
 *   series or slice encoding.
 * @csspart legend-text - Extra per-item text after the series label, rendered only when `legendText` is set.
 * @csspart live-region - The current mark announcement for keyboard users.
 * @csspart data-list - A visually hidden sampled list of plotted data points (single-series only).
 * @csspart data-table-toggle - The disclosure button rendered by `dataTableToggle`.
 * @cssprop [--lr-lite-chart-data-table-toggle-border-color=var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border))] - Resting border color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-bg=var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface))] - Resting background of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-color=var(--lr-chart-data-table-toggle-color, var(--lr-color-text))] - Resting text color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-inline-size=var(--lr-chart-data-table-toggle-inline-size, auto)] - Inline size of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-justify=var(--lr-chart-data-table-toggle-justify, auto)] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-hover-bg=var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))] -
 *   Hover background of the `dataTableToggle` disclosure button; falls back to the chart family's
 *   shared token.
 * @cssprop --lr-lite-chart-data-table-toggle-active-bg - Pressed background of the
 *   `dataTableToggle` disclosure button; defaults to the chart family's shared
 *   `--lr-chart-data-table-toggle-active-bg`, then a mix of the hover background with the shared
 *   active mix partner.
 * @csspart data-table - Container for the accessible data alternative. Pie and doughnut always use a category table.
 * @csspart table - The generated semantic table inside the `data-table` container.
 * @csspart limit - Explanation shown when admission retains only part of the supplied input; it says
 *   which end was dropped.
 * @csspart data-truncation - Explanation shown when built-in marks/data alternatives sample
 *   the retained input within the record and width budgets; a quiet, unannounced zoom hint
 *   (`data-hint`) while the chart can zoom.
 * @slot data-table - An optional consumer-provided complete/paginated accessible data alternative.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - Consumer-owned chart height. The `height`
 *   property supplies only a private fallback, so this public token always wins when set.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Synchronized tooltip background.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Synchronized tooltip text color.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Grid-line color.
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Axis and legend-detail color.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-2xs)] - Axis tick-label font size. Same
 *   token name as `lr-chart`'s canvas equivalent, so theming either retunes both.
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - Legend label color.
 * @cssprop [--lr-chart-legend-gap=var(--lr-space-s)] - Gap between legend items.
 * @cssprop [--lr-chart-legend-padding=var(--lr-space-xs)] - Block padding of the legend.
 * @cssprop [--lr-chart-legend-font-size=var(--lr-font-size-xs)] - Legend label font size.
 * @cssprop [--lr-chart-legend-swatch-size=var(--lr-size-0-7em)] - Legend swatch inline and block size.
 * @cssprop [--lr-chart-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch corner radius.
 * @cssprop [--lr-chart-legend-justify=center] - `justify-content` of the legend row, for example
 *   `center` or `flex-end`.
 * @cssprop [--lr-chart-legend-item-min-height=var(--lr-icon-button-size)] - Minimum legend button block size.
 * @cssprop [--lr-chart-legend-item-padding=var(--lr-space-2xs)] - Legend button padding.
 * @cssprop [--lr-chart-legend-item-hover-bg=var(--lr-color-brand-quiet)] - Hovered legend button fill.
 * @cssprop --lr-chart-legend-item-active-bg - Pressed legend button fill.
 * @cssprop [--lr-chart-legend-item-line-height=inherit] - Line height of each legend item.
 * @cssprop [--lr-chart-legend-side-max=var(--lr-size-15rem)] - Maximum side-legend track size.
 * @cssprop [--lr-chart-color-1=var(--lr-color-chart-1)] - First series color.
 * @cssprop [--lr-chart-color-2=var(--lr-color-chart-2)] - Second series color.
 * @cssprop [--lr-chart-color-3=var(--lr-color-chart-3)] - Third series color.
 * @cssprop [--lr-chart-color-4=var(--lr-color-chart-4)] - Fourth series color.
 * @cssprop [--lr-chart-color-5=var(--lr-color-chart-5)] - Fifth series color.
 * @cssprop [--lr-chart-color-6=var(--lr-color-chart-6)] - Sixth series color.
 * @cssprop [--lr-chart-color-7=var(--lr-color-chart-7)] - Seventh series color.
 * @cssprop [--lr-chart-color-8=var(--lr-color-chart-8)] - Eighth series color.
 * @cssprop [--lr-lite-chart-selected-outline-color=var(--lr-color-brand)] - Stroke for a bar/point whose category index is in `selectedIndices`.
 * @cssprop [--lr-lite-chart-selected-outline-width=var(--lr-border-width-medium)] - Stroke width for a bar/point whose category index is in `selectedIndices`.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Tile size of the texture painted on
 *   `[part='legend-swatch']` while `forced-colors: active` matches, where the eight-color series
 *   ramp collapses onto a repeating system-color cycle and the texture becomes the only channel
 *   keeping series apart. Declared on the swatch part rather than the host; the stripe width within
 *   a tile stays `--lr-border-width-thin`, so a larger step spaces the stripes further apart.
 *   Shared verbatim with `<lr-chart>` and `<lr-box-plot>`.
 * @csspart time-band - Filled area between two prepared time series.
 * @csspart time-readout - Shared readout for pointer and keyboard time comparisons.
 * @csspart sync-crosshair - Decorative category crosshair shown while a sync group is active.
 * @csspart category-target - The named button containing a category's bars in category interaction mode.
 * @csspart category-gap - One full-height placeholder for an explicitly missing category.
 * @csspart gap-mark - Noninteractive full-height placeholder for a missing chart value.
 * @cssprop [--lr-lite-chart-gap-color=var(--lr-color-neutral-fill-quiet)] - Fill color of a missing-value placeholder.
 * @csspart sync-tooltip - Noninteractive text tooltip showing this chart's matched category values.
 * @cssprop [--lr-chart-sync-crosshair-color=var(--lr-color-text)] - Shared category crosshair color.
 * @cssprop [--lr-chart-sync-crosshair-width=var(--lr-border-width-thin)] - Shared category crosshair width.
 * @status stable
 * @since 4.0.0
 */
export class LyraLiteChart extends LyraElement<LyraLiteChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chart: LYRA_DEFAULT_chart,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartDataSampled: LYRA_DEFAULT_chartDataSampled,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartPlotSampled: LYRA_DEFAULT_chartPlotSampled,
    chartPointCoordinates: LYRA_DEFAULT_chartPointCoordinates,
    chartPreparedSummary: LYRA_DEFAULT_chartPreparedSummary,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSeriesLabel: LYRA_DEFAULT_chartSeriesLabel,
    chartSummary: LYRA_DEFAULT_chartSummary,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartTotal: LYRA_DEFAULT_chartTotal,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    liteChartBarLabel: LYRA_DEFAULT_liteChartBarLabel,
    liteChartCustomMarkSummary: LYRA_DEFAULT_liteChartCustomMarkSummary,
    liteChartInputLimitFirst: LYRA_DEFAULT_liteChartInputLimitFirst,
    liteChartInputLimitLast: LYRA_DEFAULT_liteChartInputLimitLast,
    liteChartMarkSummary: LYRA_DEFAULT_liteChartMarkSummary,
    liteChartOverviewEnd: LYRA_DEFAULT_liteChartOverviewEnd,
    liteChartOverviewStart: LYRA_DEFAULT_liteChartOverviewStart,
    liteChartOverviewWindow: LYRA_DEFAULT_liteChartOverviewWindow,
    liteChartZoomRange: LYRA_DEFAULT_liteChartZoomRange,
    liteChartZoomReset: LYRA_DEFAULT_liteChartZoomReset,
    liteChartZoomSampled: LYRA_DEFAULT_liteChartZoomSampled,
    liteChartZoomSelection: LYRA_DEFAULT_liteChartZoomSelection,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    resetZoom: LYRA_DEFAULT_resetZoom,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-datum-activate',
    'lr-legend-visibility-change-request', 'lr-legend-visibility-change',
  ]);

  // `datasets` snapshots in its own setter, after trimming any series past the shared bound.
  // `labels` too: its admission bound follows `zoomable`/`with-overview`/`follow-latest`/`time-axis`.
  protected static override readonly ownedCollectionProperties = Object.freeze([
    'categoryBands',
    'annotations',
    'missingCategories',
    'hiddenDatasets',
    'selectedIndices',
    'seriesColors',
  ]);

  static override styles = [LyraElement.styles, specialistTokens, styles, srOnly, bidiStyles, loadingBlockStyles];

  /** Rendering type. Pie and doughnut use one categorical series. Unknown values fall back to bar. */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartType(value) } })
  type: LyraLiteChartType = 'bar';
  /**
   * Property-only immutable whole-source summary. Takes precedence over labels and datasets.
   * Series require line/bar. Categories support bar, pie and doughnut.
   * All render entries (including gap separators) must fit aggregate maxRecords, with two slots
   * reserved for an isolated exact-point overlay. Semantic samples plus the overlay stay at most
   * 9,000; unlike lr-chart, no separate rows x series table-cell ceiling applies. Four samples without gaps need at
   * least six maxRecords slots; each line gap needs another slot. Oversized summaries fail visibly.
   * Ordered series use original numeric x positions and reject stacked=true. barX and
   * barSlotWidth and category synchronization affect only legacy/category data. CSV exports one displayed observation per
   * row with source index and coordinates in its label; other series cells remain empty.
   * Reassign or explicitly requestUpdate after changing a host-authored descriptor/revision.
   */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;

  /** Colors for prepared series, as `[seriesId, color]` pairs keyed by prepared series or category
   * series ID. Each color is a CSS color, including `var()` and `color-mix()`, painting the series'
   * marks, legend swatch and any time band whose lower bound it is. The first pair for an ID wins.
   * Unlisted IDs and invalid colors use the eight-color `--lr-chart-color-N` palette, which cycles
   * from the ninth series onward. Raw `datasets` take a `color` per series instead. */
  @property({ attribute: false }) seriesColors: LyraLiteChartSeriesColors = [];


  private preparedDirty = true;
  private preparedActive = false;
  private preparedChanged = false;
  private preparedInvalid = false;
  private preparedPending = false;
  private preparedRequestFailed = false;
  private announcedPreparedInvalid = false;
  private preparedBaseModel?: PreparedChartModel;
  private preparedModel?: PreparedChartModel;
  private preparedEffective?: { model: PreparedChartModel; colors: LyraLiteChartSeriesColors; datasets: readonly LyraLiteChartSeries[]; missing: ReadonlySet<number> };
  private readonly preparedRequests = new SourceRequestController(this, {
    channels: ['point'] as const, onReset: () => { this.preparedPending = false; }, deferDisconnect: true,
  });

  private refreshPreparedModel(): void {
    if (!this.preparedDirty) return;
    this.preparedDirty = false;
    this.preparedChanged = true;
    this.preparedInvalid = false;
    this.preparedRequestFailed = false;
    this.preparedBaseModel = this.preparedModel = undefined;
    this.preparedEffective = undefined;
    this.polarScale = undefined;
    const input = this.preparedData;
    this.preparedActive = input !== null;
    try {
      if (input !== null) {
        // The lite chart lists prepared rows through its maxRecords-bounded mark sample and never
        // builds a rows x series table from them, so it admits any shape within maxRecords
        // instead of rejecting the whole plot for a table budget.
        const model = prepareChartModel(input, this.effectiveType, normalizeChartRecordLimit(this.maxRecords, MAX_LITE_CHART_RECORDS),
          { tableCells: Number.POSITIVE_INFINITY });
        if (model.kind === 'series' && this.stacked) throw new TypeError('Ordered series cannot be stacked');
        this.preparedBaseModel = this.preparedModel = model;
        this.preparedRequests.setSource(input, model.revision);
      } else this.preparedRequests.setSource(undefined, undefined);
    } catch {
      this.preparedInvalid = true;
      this.preparedRequests.setSource(undefined, undefined);
    }
  }

  /**
   * Resolves one original source position and adds a bounded isolated overlay. Returns false for
   * missing, invalid, canceled or obsolete points. It never interprets sourceIndex as a peer index
   * or scans the original source. An optional queryRange refines a bounded index neighborhood
   * around the revealed point; no source index is inferred from an x coordinate.
   */
  async revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean> {
    if (!this.isConnected || !ref || typeof ref.seriesId !== 'string') return false;
    ref = Object.freeze({ seriesId: ref.seriesId, sourceIndex: ref.sourceIndex });
    if (this.preparedDirty) await this.updateComplete;
    const model = this.preparedBaseModel;
    if (!model || model.kind !== 'series') return false;
    const series = model.series.find(series => series.id === ref.seriesId);
    if (!series || !Number.isSafeInteger(ref.sourceIndex) || ref.sourceIndex < 0 || ref.sourceIndex >= series.counts.sourceCount) return false;
    const lease = this.preparedRequests.begin('point', this.effectiveLocale);
    if (!lease) return false;
    this.preparedPending = true;
    this.preparedRequestFailed = false;
    this.requestUpdate('preparedView', null);
    const signal = lease.context.signal;
    try {
      const result = await revealPreparedSourcePoint(model, ref, signal,
        () => lease.isCurrent() && this.preparedBaseModel === model);
      if (result.status !== 'ready' || !lease.isCurrent() || this.preparedBaseModel !== model || model.source.revision !== model.revision) return false;
      this.preparedModel = result.model;
      this.preparedChanged = true;
      this.preparedEffective = undefined;
      this.recordSampleMemo = undefined;
      this.tableSampleMemo = undefined;
      this.marksMemo = undefined;
      this.listedMarksMemo = undefined;
      this.dataTableRows = undefined;
      return true;
    } catch {
      if (lease.isCurrent()) {
        this.preparedRequestFailed = true;
        this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
      }
      return false;
    } finally {
      if (lease.isCurrent()) {
        this.preparedPending = false;
        this.requestUpdate('preparedView', null);
      }
    }
  }

  private get displayDatasets(): readonly LyraLiteChartSeries[] {
    if (!this.preparedActive) return this.datasets;
    const model = this.preparedModel;
    if (!model) return [];
    if (this.preparedEffective?.model === model && this.preparedEffective.colors === this.seriesColors) return this.preparedEffective.datasets;
    // Empty aggregates still carry numeric values in the prepared protocol. Exclude explicitly
    // missing categories from every display surface, including the axis domain and legend totals.
    const missing = model.kind === 'categories' && this.effectiveType === 'bar' && this.missingCategories?.length
      ? resolveMissingCategories(this.missingCategories, model.categoryIds, model.categoryIds.map((_, index) => index),
          index => model.categoryCounts[index] === 0)
      : new Set<number>();
    const colors = new Map<string, string>();
    try {
      for (const entry of this.seriesColors ?? []) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' && !colors.has(entry[0])) colors.set(entry[0], entry[1]);
      }
    } catch { colors.clear(); }
    const datasets = model.series.map(series => Object.freeze({ label: series.label,
      ...(colors.has(series.id) ? { color: colors.get(series.id) } : {}),
      data: model.kind === 'series' ? Object.freeze(series.samples.map(point => point?.y ?? null))
        : missing.size ? Object.freeze(series.values.map((value, index) => missing.has(index) ? null : value)) : series.values }));
    this.preparedEffective = { model, colors: this.seriesColors, datasets, missing };
    return datasets;
  }
  private get displayLabels(): readonly string[] {
    return this.preparedActive ? this.preparedModel?.labels ?? [] : this.labels;
  }
  private datumLabel(datasetIndex: number, index: number): string {
    const point = this.preparedModel?.kind === 'series' ? this.preparedModel.series[datasetIndex]?.samples[index] : undefined;
    return point ? `${point.sourceIndex}: ${this.localize('chartPointCoordinates', undefined, {
      x: formatChartValue(point.x, this.effectiveLocale), y: point.y === null ? '' : formatChartValue(point.y, this.effectiveLocale),
    })}` : this.displayLabels[index] ?? '';
  }
  private preparedXDomainCache?: { model: PreparedChartModel; lo: number; hi: number };
  private preparedXDomain(model: PreparedChartModel): { lo: number; hi: number } {
    if (this.preparedXDomainCache?.model === model) return this.preparedXDomainCache;
    let lo = Infinity;
    let hi = -Infinity;
    for (const series of model.series) {
      if (series.xDomain) {
        lo = Math.min(lo, series.xDomain.min);
        hi = Math.max(hi, series.xDomain.max);
      }
    }
    const entry = { model, lo, hi };
    this.preparedXDomainCache = entry;
    return entry;
  }
  private preparedX(datasetIndex: number, index: number, plotX: number, plotW: number): number {
    const model = this.preparedModel;
    const point = model?.series[datasetIndex]?.samples[index];
    if (!model || !point) return plotX;
    const { lo, hi } = this.preparedXDomain(model);
    const fraction = lo === hi ? 0.5 : domainFraction(point.x, lo, hi);
    return plotX + (this.effectiveDirection === 'rtl' ? 1 - fraction : fraction) * plotW;
  }
  /** Compare prepared lines across independent timestamps, with bound pairs, dashes and nearest-sample readouts. */
  @property({ attribute: false }) timeComparison?: LyraLiteChartTimeComparison;

  private comparisonBounds?: { left: number; width: number; min: number; max: number };
  private comparisonOutputId = nextId('lite-chart-time-readout');

  private showTimeReading(time?: number): void {
    const output = this.renderRoot.querySelector<HTMLElement>('[part="time-readout"]');
    if (!output) return;
    const series = this.preparedModel?.series;
    if (time === undefined || !series || !this.timeComparison || this.withoutTooltip) {
      output.textContent = '';
      return;
    }
    const rows = this.recordSample().seriesIndexes.filter(index => !this.boundOnly(index)).map(index => {
      const item = series[index]!;
      const tolerance = this.timeComparison?.series?.[item.id]?.tolerance;
      const nearest = nearestTimeSample(item, time, typeof tolerance === 'number' && Number.isFinite(tolerance) ? Math.max(0, tolerance) : Infinity);
      return { id: item.id, label: item.label, sampleTime: nearest?.x ?? null, value: nearest?.y ?? null };
    });
    const formatted = callerFormatterText(this.timeComparison.format, time, rows);
    const dateLabel = formatted === undefined && Number.isFinite(new Date(time).getTime())
      ? getDateTimeFormat(this.effectiveLocale, { dateStyle: 'medium', timeStyle: 'short', timeZone: resolveChartTimeZone(this.timeZone) }).format(time)
      : '';
    const text = formatted ?? rows.map(row =>
      this.localize('liteChartBarLabel', undefined, { series: row.label, label: dateLabel || formatChartValue(time, this.effectiveLocale),
        value: row.value === null ? this.localize('noData') : formatChartValue(row.value, this.effectiveLocale) })).join(this.localize('chartSummarySeparator'));
    if (output.textContent !== text) output.textContent = text;
  }

  private pointerSvgPosition(event: PointerEvent | MouseEvent): DOMPoint | undefined {
    const matrix = this.svgEl?.getScreenCTM();
    if (!matrix) return undefined;
    let inverse: DOMMatrix;
    try {
      inverse = matrix.inverse();
    } catch {
      return undefined;
    }
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    return Number.isFinite(position.x) && Number.isFinite(position.y) ? position : undefined;
  }

  private comparisonPointer(event: PointerEvent): void {
    const bounds = this.comparisonBounds;
    if (!bounds || !bounds.width) return;
    const position = this.pointerSvgPosition(event);
    if (!position) return;
    const fraction = (position.x - bounds.left) / bounds.width;
    if (fraction < 0 || fraction > 1 || position.y < this.syncPlot.y || position.y > this.syncPlot.y + this.syncPlot.height) {
      this.showTimeReading();
      return;
    }
    const t = this.effectiveDirection === 'rtl' ? 1 - fraction : fraction;
    this.showTimeReading((1 - t) * bounds.min + t * bounds.max);
  }

  private renderCalendarTicks(plotX: number, plotW: number, y: number) {
    const unit = this.timeAxis;
    if (this.effectiveType !== 'line' || this.preparedModel?.kind !== 'series' || (unit !== 'hour' && unit !== 'day' && unit !== 'month')) return nothing;
    const domains = this.preparedModel.series.flatMap(series => series.xDomain ? [series.xDomain] : []);
    if (!domains.length) return nothing;
    const min = Math.min(...domains.map(domain => domain.min));
    const max = Math.max(...domains.map(domain => domain.max));
    const limit = Math.max(1, Math.min(20, Math.floor(plotW / 85), typeof this.maxLabels === 'number' ? finiteCount(this.maxLabels, 1) : 20));
    return calendarTicks(min, max, unit, limit, this.effectiveLocale, resolveChartTimeZone(this.timeZone)).map(({ value, label }) => {
      const fraction = min === max ? 0.5 : domainFraction(value, min, max);
      const x = plotX + (this.effectiveDirection === 'rtl' ? 1 - fraction : fraction) * plotW;
      const anchor = fraction < 0.1 ? 'start' : fraction > 0.9 ? 'end' : 'middle';
      return svg`<text part="axis-label" data-axis="x" x=${x} y=${y} text-anchor=${anchor}>${label}</text>`;
    });
  }
  private preparedDescription(): string {
    const model = this.preparedModel;
    if (!model) return this.description ?? '';
    const summary = this.localize('chartPreparedSummary', undefined, {
      validCount: formatChartValue(model.validCount, this.effectiveLocale),
      invalidCount: formatChartValue(model.invalidCount, this.effectiveLocale),
      displayedCount: formatChartValue(model.displayedCount, this.effectiveLocale),
    });
    // preparedModel is only ever set together with, or derived from, preparedBaseModel.
    const domains = this.preparedBaseModel!.series.flatMap((series, datasetIndex) => {
      if (!series.yDomain) return [];
      const first = series.samples[0]?.y ?? 0, last = series.samples.at(-1)?.y ?? 0;
      const formatExtreme = (value: number, statistic: 'min' | 'max') =>
        callerFormatterText(this.formatter, { value, surface: 'spoken', statistic, axis: 'y', datasetIndex, seriesLabel: series.label }) ??
        formatChartValue(value, this.effectiveLocale);
      return [this.localize('chartSummary', undefined, { label: series.label,
        count: formatChartValue(series.counts.validCount, this.effectiveLocale),
        min: formatExtreme(series.yDomain.min, 'min'), max: formatExtreme(series.yDomain.max, 'max'),
        trend: this.localize(last > first ? 'chartTrendIncreasing' : last < first ? 'chartTrendDecreasing' : 'chartTrendFlat'),
      })];
    });
    return [this.description, ...domains, summary].filter(Boolean).join(this.localize('chartSummarySeparator'));
  }

  /** Inclusive category ranges with a label, optional accessibleLabel, fill, pattern and edge.
   * Labels shift inward at plot edges and are ellipsized if wider than the plot.
   * Set labelVisible to false to keep just the accessible name and tooltip context.
   * The default placement paints behind the marks. Strip placement reserves one row above them.
   * Bands apply to bar charts and categorical line charts. Invalid ranges are omitted. */
  @property({ attribute: false }) categoryBands: readonly LyraLiteChartCategoryBand[] = [];

  /** Reference lines and ranges on the value axis or zero-based category indexes. Polar charts
   * ignore annotations. Numeric series support value-axis annotations only. Labelled category
   * annotations get reserved rows above the plot, so their labels never cover the marks or each
   * other; on bar charts a category range covers whole categories. */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];

  private annotationSnapshot?: { source: readonly LyraChartAnnotation[]; values: readonly LyraChartAnnotation[] };
  private resolvedAnnotations(): readonly LyraChartAnnotation[] {
    const previous = this.annotationSnapshot;
    if (previous?.source === this.annotations) return previous.values;
    const values = projectChartAnnotations(this.annotations);
    this.annotationSnapshot = { source: this.annotations, values };
    return values;
  }

  /** Explicit missing categories in bar and line charts. Each sampled category draws one
   * placeholder and one localized table entry. Use a zero-based index, first exact raw label,
   * or prepared category ID. Raw categories with a finite value and prepared categories with
   * observations keep their data. Ordered numeric series have no categories. */
  @property({ attribute: false }) missingCategories: readonly (number | string)[] = [];

  private _labels: readonly string[] = Object.freeze([]);
  private labelsTruncated = false;
  /**
   * Category labels for the x axis, aligned by index with each series' `data`. Property-only; assign
   * a new array after changes. A bounded, clone-owned readonly snapshot of at most 10,000 labels, or
   * 200,000 while the chart is `zoomable` or `with-overview` (see `datasets`); `follow-latest` or
   * `time-axis` keeps the newest labels of a longer array instead of the first ones.
   * @default []
   */
  @property({ attribute: false })
  get labels(): readonly string[] {
    return this._labels;
  }
  set labels(value: readonly string[]) {
    if (this.datasetsSources.isRebind('labels', value, this._labels)) return;
    const previous = this._labels;
    this.admitLabels(value);
    this.requestUpdate('labels', previous);
  }
  /** Maximum sampled records across all series (default 1,000). Values from 2 up to the hard maximum
   * of 5,000 are honored; larger values clamp to 5,000, and blank or non-numeric values use the
   * default. Raise it only for a many-series comparison that needs the room: every record is an SVG
   * mark plus a data-table or data-list entry, so render cost grows faster than linearly with it.
   * Fit layouts also thin the plotted marks to the measured width; the generated data table and
   * data list are bounded by this budget alone. Sampling retains endpoints and bucket extrema;
   * callbacks and events continue to use source indexes. */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;
  private _datasets: readonly LyraLiteChartSeries[] = Object.freeze([]);
  private datasetsTruncated = false;
  private readonly datasetsSources = new CollectionSourceTracker();
  /**
   * Series with an array `data` payload. Malformed entries are dropped without hiding siblings.
   * A bounded, clone-owned readonly snapshot: each series keeps its first 10,000 values (fewer
   * when more than four series share the 45,000-value bound) rather than being dropped.
   *
   * A `zoomable` or `with-overview` chart holds a long history instead: up to 200,000 values per
   * series and 1,000,000 across all series (about 8 MB of numbers, plus the labels), because its
   * overview is bucketed and its plot and table sample only the shown window. Wherever a bound
   * still applies, `follow-latest` or `time-axis` keeps the newest values instead of the first
   * ones (`labels` and every series drop the same leading categories, so they stay aligned), and
   * the `limit` notice says which end was dropped. Turning these modes on or off
   * re-admits the last assigned arrays while the host still holds them.
   */
  @property({ attribute: false })
  get datasets(): readonly LyraLiteChartSeries[] {
    return this._datasets;
  }
  set datasets(value: readonly LyraLiteChartSeries[]) {
    if (this.datasetsSources.isRebind('datasets', value, this._datasets)) return;
    const previous = this._datasets;
    this.admitDatasets(value);
    this.requestUpdate('datasets', previous);
  }

  /** The bound and retained end that `labels` and `datasets` were last admitted with. */
  private inputAdmission = '';
  /** The last assigned caller arrays, kept weakly so a mode change can admit them again. */
  private readonly inputSources = new Map<'labels' | 'datasets', WeakRef<object>>();
  /** Length of the last assigned `labels`, and series count and longest series of `datasets`. */
  private labelsExtent = 0;
  private seriesExtent = { count: 0, domain: 0 };
  /** Leading categories each input dropped while keeping its newest entries. Both match, so labels
   *  and every series stay aligned by category. */
  private readonly inputOffsets = { labels: 0, datasets: 0 };

  /** Whether the current modes admit a long history, and which end of a longer input they keep. */
  private inputAdmissionMode(): { long: boolean; retain: 'oldest' | 'newest'; key: string } {
    const long = this.zoomable || this.withOverview;
    // Follow-latest and a time axis read the input as a chronology, so its newest end is the one kept.
    const retain = this.followLatest || this.timeAxis ? 'newest' : 'oldest';
    return { long, retain, key: `${long}:${retain}` };
  }

  /** Values one series keeps under the current modes (labels never keep more). */
  private seriesValueBound(): number {
    return chartSeriesValueLimit(this.seriesExtent.count, 1, this.inputAdmissionMode().long);
  }

  /** Leading categories that labels and every series drop together to keep the newest entries. */
  private newestInputOffset(): number {
    if (this.inputAdmissionMode().retain !== 'newest') return 0;
    return Math.max(0, Math.max(this.labelsExtent, this.seriesExtent.domain) - this.seriesValueBound());
  }

  /** Whether admitting the last assigned input under the current modes drops any of it. */
  private inputTrims(name: 'labels' | 'datasets'): boolean {
    if (this.newestInputOffset() > 0) return true;
    const long = this.inputAdmissionMode().long;
    return name === 'labels'
      ? this.labelsExtent > (long ? LONG_CHART_SNAPSHOT_CEILINGS.entries : PUBLIC_COLLECTION_ENTRY_LIMIT)
      : this.seriesExtent.count > PUBLIC_COLLECTION_ENTRY_LIMIT || this.seriesExtent.domain > this.seriesValueBound();
  }

  private rememberSource(name: 'labels' | 'datasets', value: unknown): void {
    if (typeof value === 'object' && value !== null && typeof WeakRef === 'function') {
      this.inputSources.set(name, new WeakRef(value));
    } else {
      this.inputSources.delete(name);
    }
  }

  private snapshotInputOptions(onTruncate?: PublicCollectionSnapshotOptions['onTruncate']): PublicCollectionSnapshotOptions {
    const mode = this.inputAdmissionMode();
    this.inputAdmission = mode.key;
    return { retain: mode.retain, ...(mode.long ? { ceilings: LONG_CHART_SNAPSHOT_CEILINGS } : {}), ...(onTruncate ? { onTruncate } : {}) };
  }

  private admitLabels(value: unknown): void {
    this.labelsExtent = Array.isArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
    const list = Array.isArray(value) ? value as readonly unknown[] : undefined;
    const offset = list ? Math.min(this.newestInputOffset(), this.labelsExtent) : 0;
    const source = list && offset > 0
      ? Array.from({ length: this.labelsExtent - offset }, (_, entry) => readOwnDataValue(list, String(entry + offset)))
      : value;
    let truncated = offset > 0;
    const snapshot = snapshotPublicCollection(source, this.ownerDocument?.defaultView, this.snapshotInputOptions(() => { truncated = true; }));
    this.labelsTruncated = truncated;
    if (truncated && DEV_DIAGNOSTICS) {
      devWarnOnce(collectionTruncationWarningKey(this.localName, 'labels'),
        `<${this.localName}>: 'labels' exceeded its entry bound and kept only its ${this.inputAdmissionMode().retain} entries.`);
    }
    this._labels = Array.isArray(snapshot) ? snapshot as readonly string[] : Object.freeze([]);
    // The shared offset, even where it passes the end of a shorter `labels`.
    this.inputOffsets.labels = this.newestInputOffset();
    this.rememberSource('labels', value);
    this.alignInput('datasets');
  }

  private admitDatasets(value: unknown): void {
    const mode = this.inputAdmissionMode();
    this.seriesExtent = chartSeriesExtent(value);
    const offset = this.newestInputOffset();
    const bounded = boundChartSeriesValues(value, 1, { ...mode, offset });
    this.datasetsTruncated = bounded !== undefined;
    this.polarScale = undefined;
    this._datasets = normalizeLiteChartSeries(snapshotPublicCollection(
      bounded ?? value,
      this.ownerDocument?.defaultView,
      { ...this.snapshotInputOptions(), onResult: result => { this.datasetsTruncated ||= result.truncated; } },
    ));
    this.inputOffsets.datasets = offset;
    this.rememberSource('datasets', value);
    this.alignInput('labels');
  }

  /**
   * Keeps `name` on the categories the other input now starts at after the other input changed
   * the shared newest-entries offset: re-admits the caller's array while it is still held, and
   * otherwise drops or pads (with blank labels and `null` values) the snapshot's leading entries.
   */
  private alignInput(name: 'labels' | 'datasets'): void {
    const offset = this.newestInputOffset();
    const delta = offset - this.inputOffsets[name];
    if (delta === 0) return;
    const source = this.inputSources.get(name)?.deref();
    if (!source && (name === 'labels' ? this._labels : this._datasets).length === 0) {
      this.inputOffsets[name] = offset;
      return;
    }
    if (name === 'labels') {
      const previous = this._labels;
      if (source) {
        this.admitLabels(source);
      } else {
        this._labels = Object.freeze([...Array.from({ length: Math.max(0, -delta) }, () => ''), ...previous.slice(Math.max(0, delta))]);
        this.inputOffsets.labels = offset;
        this.labelsTruncated = true;
      }
      this.requestUpdate('labels', previous);
    } else {
      const previous = this._datasets;
      if (source) {
        this.admitDatasets(source);
      } else {
        const shift = <T>(values: readonly T[], blank: T): readonly T[] =>
          Object.freeze([...Array.from({ length: Math.max(0, -delta) }, () => blank), ...values.slice(Math.max(0, delta))]);
        this._datasets = Object.freeze(previous.map(series => Object.freeze({
          ...series,
          ...(Array.isArray(series.colors) ? { colors: shift(series.colors, '') } : {}),
          data: shift(series.data, null),
        })));
        this.datasetsSources.isRebind('datasets', this._datasets, previous);
        this.inputOffsets.datasets = offset;
        this.datasetsTruncated = true;
      }
      this.requestUpdate('datasets', previous);
    }
  }

  /** Re-admits trimmed inputs after `zoomable`, `with-overview`, `follow-latest` or `time-axis`
   *  changed their bound. */
  private readmitInputs(): void {
    if (this.inputAdmissionMode().key === this.inputAdmission) return;
    const beforeDatasets = this._datasets;
    for (const name of ['labels', 'datasets'] as const) {
      if (name === 'datasets' && this._datasets !== beforeDatasets) continue;
      const truncated = name === 'labels' ? this.labelsTruncated : this.datasetsTruncated;
      if (!truncated && !this.inputTrims(name) && this.inputOffsets[name] === 0) continue;
      const source = this.inputSources.get(name)?.deref();
      if (!source) continue;
      if (name === 'labels') {
        const previous = this._labels;
        this.admitLabels(source);
        this.requestUpdate('labels', previous);
      } else {
        const previous = this._datasets;
        this.admitDatasets(source);
        this.requestUpdate('datasets', previous);
      }
    }
  }
  /**
   * Deliberately opt-in (default `false`), unlike `lr-chart`'s negative-polarity `withoutLegend`
   * (legend shown by default): `lr-lite-chart`'s typical single-series sparkline-adjacent usage is
   * more often legend-redundant than `lr-chart`'s typical multi-dataset case.
   */
  @property({ type: Boolean, attribute: 'with-legend' }) withLegend = false;

  /** Hidden original dataset indexes. Unset or empty shows every series. Programmatic writes do not emit legend events. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[];

  private visibilityCache?: {
    source?: readonly number[];
    datasets: readonly LyraLiteChartSeries[];
    hidden: Set<number>;
    indexes: number[];
    visible: readonly LyraLiteChartSeries[];
  };

  private seriesVisibility() {
    const datasets = this.displayDatasets;
    const cached = this.visibilityCache;
    if (cached && cached.source === this.hiddenDatasets && cached.datasets === datasets) return cached;
    const hidden = new Set(normalizeHiddenDatasets(this.hiddenDatasets, datasets.length));
    const indexes = datasets.map((_, index) => index).filter(index => !hidden.has(index));
    return this.visibilityCache = { source: this.hiddenDatasets, datasets, hidden, indexes,
      visible: hidden.size ? indexes.map(index => datasets[index]!) : datasets };
  }

  private toggleDataset(datasetIndex: number): void {
    const generation = this.activationGeneration;
    const toggle = proposeLegendToggle(datasetIndex, [...this.seriesVisibility().hidden],
      detail => this.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      () => !this.isConnected || generation !== this.activationGeneration);
    if (!toggle) return;
    this.hiddenDatasets = toggle.nextHidden;
    this.emit('lr-legend-visibility-change', legendVisibilityDetail(datasetIndex, toggle.visible, toggle.nextHidden));
  }

  /** Logical placement for the optional DOM legend. Deliberately `'bottom'`, unlike `lr-chart`'s
   *  `'top'` default -- shared with `lr-box-plot` via `chart-chrome.ts`'s
   *  `normalizeChartChromeLegendPosition()` default. */
  @property({
    attribute: 'legend-position',
    converter: { fromAttribute: normalizeChartChromeLegendPosition },
  })
  legendPosition: LyraChartChromeLegendPosition = 'bottom';
  /** Renders a size-stable skeleton over the plot area (the chart's height) instead of the marks,
   *  sets `aria-busy="true"`, and respects reduced motion. `false` (the default). */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** A CSS `height`; invalid values leave the default height token in control. The public
   * `--lr-chart-height` token always takes precedence over this private fallback. */
  @property() height = '280px';
  /** Horizontal axis title. Long titles ellipsize to fit while retaining their full accessible name. */
  @property({ attribute: 'x-label' }) xLabel = '';
  /** Vertical axis title. Long titles ellipsize to fit while retaining their full accessible name. */
  @property({ attribute: 'y-label' }) yLabel = '';
  /** Lets the value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;

  /** Choose one button per visible bar (point) or one full-height lane per rendered category
   * (category). Empty categories stay inactive. Applies to grouped and stacked categorical bars. */
  @property({ attribute: 'bar-interaction', converter: literalSetConverter<LyraLiteChartBarInteraction>(['point', 'category'], 'point') })
  barInteraction: LyraLiteChartBarInteraction = 'point';
  /** Formats a category button's accessible name and lane tooltip. A blank or unavailable name
   * falls back to the original category label, then its localized one-based position. */
  @property({ attribute: false }) categoryText?: (label: string, index: number) => string;

  private get categoryInteraction(): boolean {
    return this.barInteraction === 'category' && this.effectiveType === 'bar' && this.preparedModel?.kind !== 'series';
  }

  /** Stacks each category's bars into one segmented bar. Ignored for `type="line"`. */
  @property({ type: Boolean }) stacked = false;
  /** Formats a y-axis tick value for display (e.g. `(v) => \`$${v.toFixed(2)}\``). Falls back to the
   *  built-in nice-number formatter when unset. */
  @property({ attribute: false }) tickFormat?: (value: number) => string;
  /** Formats finite numeric cells in the built-in multi-series accessible table, including its
   *  opt-in total cells. Unset preserves locale-aware number formatting. */
  @property({ attribute: false }) tableCellFormatter?: LyraLiteChartTableCellFormatter;
  /** Unified context-object formatter shared with the Chart.js-backed chart surfaces. */
  @property({ attribute: false }) formatter?: LyraChartFormatter | undefined;
  /** Adds a localized total column to the built-in multi-series accessible table for a stacked
   *  bar chart. Ignored for grouped bars and line charts. */
  @property({ type: Boolean, attribute: 'table-totals' }) tableTotals = false;

  /**
   * Makes the generated data table visible; it stays screen-reader available when false. Same
   * meaning as `<lr-chart>`'s property of the same name.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;

  /**
   * Render a disclosure button above the accessible data table so a sighted reader can reveal the
   * numbers on demand, turning `withDataTable` into the disclosure's INITIAL state rather than its
   * whole behavior. The table stays in the DOM in both states, so assistive technology never loses
   * it.
   *
   * Matters more here than on `<lr-chart>`: this component exists to avoid the Chart.js peers, so
   * without it an app that chose it for that reason had to either hand-roll a `<details>` around a
   * duplicated table or adopt `<lr-chart>` and pull in Chart.js for a button — the cheap component
   * stuck with the expensive workaround.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle' }) dataTableToggle = false;

  /** Live disclosure state; null until toggled, so an untouched control follows `withDataTable`. */
  @state() private dataTableExpandedOverride: boolean | null = null;

  private readonly dataTableId = nextId('lite-chart-data-table');

  /** Identical to `withDataTable` whenever `dataTableToggle` is off, so the unset path renders no toggle. */
  private get dataTableVisible(): boolean {
    return chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  private toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }
  private _layout: LyraLiteChartLayout = 'fit';

  /** `'fit'` (default) squeezes the plot into the measured host width. `'scroll'` gives every bar
   *  a fixed `barWidth` instead, letting the plot's content width exceed the host's — the host
   *  becomes horizontally scrollable (`overflow-x: auto`) so every bar stays exactly `barWidth`
   *  wide regardless of category count. Reflects to the `layout` attribute (e.g. for
   *  `:host([layout='scroll'])` host styling). */
  @property({ reflect: true, converter: LITE_CHART_LAYOUT })
  get layout(): LyraLiteChartLayout {
    return this._layout;
  }
  set layout(next: LyraLiteChartLayout) {
    const normalized = LITE_CHART_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this._layout;
    if (old === normalized) return;
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }
  /** Fixed per-category bar width in px, used only when `layout="scroll"`. Ignored in `layout="fit"`, the
   *  default. Scroll content is capped at 1,000,000px,
   *  so an excessive requested width is reduced as needed to keep SVG and CSS geometry finite. */
  @property({ converter: blankNumberConverter(32), attribute: 'bar-width' }) barWidth = 32;
  /** Fixed per-category slot width (the category pitch) in px for `type="bar"` in `layout="fit"`,
   *  replacing the derived `plotW / labels.length` slot. Each bar group's width follows from this
   *  slot and `barGapRatio` exactly as it does from the derived slot, and default category
   *  x-origins stay `plotX + index * barSlotWidth` -- so bars can share an external column pitch
   *  such as a sibling `lr-heatmap`'s cell pitch without switching to `layout="scroll"`. The plot
   *  never overflows or scrolls: the SVG keeps the measured host width, gridlines still span the
   *  whole plot, and a pitch too wide for the host is clipped at the chart's edge. `barX` still
   *  overrides each category's x-origin. Category order stays physical left-to-right under
   *  `dir="rtl"`, where the plot starts after the small right-hand pad because the value axis sits
   *  on the right, exactly like the derived slot. Ignored by `layout="scroll"`, where `barWidth`
   *  sets the pitch, and by `type="line"`. Unset (the default) reads `undefined` and keeps the
   *  derived slot; a non-finite, zero or negative value falls back to it too, and a finite value is
   *  capped so the whole category run stays within 1,000,000px. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-slot-width' }) barSlotWidth?: number | undefined;
  /** Caps how many x-axis category labels render text once `this.displayLabels.length` exceeds it,
   *  decimating roughly evenly while always keeping the first and last label. `'auto'` derives a
   *  deterministic cap from the resolved plot width and widest rendered category label using the
   *  same width estimate as label ellipsis. Bars themselves always render regardless — only the
   *  axis text is decimated. An explicit number is authoritative. Unset (the default) renders every
   *  label. Works in either `layout` mode. */
  @property({ converter: autoNumberConverter, attribute: 'max-labels' })
  maxLabels?: number | 'auto';
  /** Overrides the x-origin `renderBars()`/the category labels would otherwise compute internally
   *  for a given category index, for `type="bar"` only (bars and their axis labels stay
   *  consistent with each other either way). Lets a consumer pixel-align this chart's bars with,
   *  e.g., a sibling `lr-heatmap`'s calendar columns by handing both components the same
   *  coordinate function. Unset (the default) uses the internal per-category slot math. The
   *  callback resolves once per rendered category
   *  per render and its finite result is shared by bars and labels; a non-finite result falls back
   *  to normal slot placement. */
  @property({ attribute: false }) barX?: ((index: number) => number) | undefined;
  /** Place categorical line points at band centers or spread them edge to edge. Unset uses band
   * centers for a nonblank sync-group and edges for standalone lines. Bars always use band centers;
   * prepared ordered series keep their numeric x coordinates. */
  @property({ attribute: 'category-alignment' }) categoryAlignment?: LyraLiteChartCategoryAlignment | undefined;
  /** Formats the per-bar/per-point `<title>` tooltip and accessible-name text — receives the category
   *  label, the raw value, and the dataset index. Falls back to the built-in raw-value template
   *  when unset (mirrors `lr-heatmap`'s `cellText` hook). */
  @property({ attribute: false }) pointText?: (label: string, value: number, datasetIndex: number) => string;
  /** Formats extra per-item text appended after a series' label in the built-in legend row (e.g. a
   *  value or percentage share) — receives the series label and its dataset index. Falls back to
   *  rendering the label alone when unset, mirroring `pointText`'s and
   *  `tickFormat`'s existing opt-in-hook convention. Has no effect while `withLegend` is `false`. */
  @property({ attribute: false }) legendText?: (label: string, datasetIndex: number) => string;
  /**
   * Visual-only override for one category-axis tick's text — receives that category's own `labels`
   * entry and its index, and returns the string to draw, or `null` to draw no tick there at all.
   *
   * Display, not data: `labels` stays the single authoritative source for the generated accessible
   * table's row headers, the per-mark `<title>`/accessible name, the live announcement and CSV
   * export, so blanking a tick here never blanks the same category anywhere a reader or a
   * spreadsheet needs it. That separation is the whole point — folding the same intent into
   * `labels` (passing `''` for the categories that should carry no tick) empties the table row
   * header too, so boundary-aligned ticks need this separate display hook.
   *
   * Complements `maxLabels` rather than replacing it: `maxLabels` decimates evenly to prevent
   * label collision and is applied FIRST, so a category it already dropped never reaches this
   * callback. Use this one for ticks that must line up with an external grouping boundary (a
   * month, a release, a shift change) instead of an even stride, and leave `maxLabels` unset there.
   *
   * The returned string is ellipsized to the tick's own slot exactly like a source label, with the
   * full text kept as the tick's accessible name; a return value that is neither a string nor
   * `null` falls back to the source label rather than reaching the DOM. A sparse tick may first
   * grow into adjacent ticks whose resolved text is `null` or empty (in either `layout`): a centered
   * tick grows symmetrically, up to half the gap to the nearest labelled tick on each side, so it
   * never reaches into a labelled neighbor's slot. A tick whose adjacent ticks are all labelled is ellipsized.
   */
  @property({ attribute: false }) axisLabelText?: ((
    label: string,
    index: number,
  ) => string | null) | undefined;
  /** `type="bar"` only: draws each bar as a rounded-top-corner shape instead of the default
   *  square-cornered rect. Default `false` renders a plain `<rect>`. */
  @property({ type: Boolean, attribute: 'rounded-bars' }) roundedBars = false;
  /** Draws and labels a full-height placeholder for sampled null values in bar and line charts.
   * Each series can override this setting. */
  @property({ attribute: 'null-style' }) nullStyle: LyraLiteChartNullStyle = 'skip';

  /** `type="bar"` only: omits a bar entirely (no mark, no `tabindex`, no tooltip) for a value that
   *  is exactly `0`. Missing values follow nullStyle. Default
   *  `false` keeps a zero-height but focusable/titled bar. */
  @property({ type: Boolean, attribute: 'skip-zero' }) skipZero = false;
  /** Draw locale-formatted UTC calendar ticks on prepared line series with epoch-millisecond x coordinates.
   *  It also marks the input as a chronology: an over-long `labels`/`datasets` array keeps its newest
   *  entries instead of the first ones. */
  @property({ attribute: 'time-axis' }) timeAxis?: LyraChartTimeUnit;
  /** IANA time zone, or `local` for the browser's zone, in which `timeAxis` ticks fall on hour, day
   * and month boundaries and in which tick labels and the default time readout are formatted.
   * Blank or unset keeps UTC; a zone the browser cannot resolve also falls back to UTC. Across a
   * daylight-saving change a skipped boundary starts at the transition and a repeated wall-clock
   * hour is labelled once. Elapsed-time positions of the marks never change. */
  @property({ attribute: 'time-zone' }) timeZone = '';
  /** Overrides the internal `PAD_LEFT` (36px) axis-gutter constant, or accepts `'auto'` to size the
   *  gutter from the exact formatted tick strings rendered in the current pass. Automatic sizing
   *  never shrinks below 36px. Fit layout bounds it to the smaller of 240px or 40% of the measured
   *  SVG width; scroll layout bounds it at 240px without feeding the explicitly-sized SVG's own
   *  width back into its gutter. An explicit numeric value is authoritative and retains the
   *  established 0..1,000,000px finite guard. The gutter is on the left in LTR and the right in
   *  RTL, keeping the y axis at logical start. Tick labels are measured with the resolved tick font.
   *  Unset keeps the 36px default unless a measured tick label would be clipped by it, in which
   *  case it widens just enough, within the automatic bounds. */
  @property({ converter: autoNumberConverter, attribute: 'value-axis-gutter' })
  valueAxisGutter?: number | 'auto';
  /** Overrides the internal `BAR_GROUP_GAP` (0.2) fraction of a category slot left as a gap between
   *  categories. Grouped bars share the remaining width with bounded internal gaps; ratios below
   *  1 retain positive bar widths. Unset (the default) keeps the 0.2 category gap. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-gap-ratio' }) barGapRatio?: number;
  /** `'linear'` (default) maps values through the standard domain fraction. `'sqrt'` compresses
   *  bar magnitudes while keeping line points and gridlines linear; stacked bars compress each
   *  signed total once and split it proportionally. `'logarithmic'` maps bars, line points and
   *  gridlines onto the same log axis with positive, bounded logarithmic ticks. Logarithmic stacks
   *  map the finite positive total once and
   *  split its extent by raw positive shares; nonpositive segments have zero natural log height.
   *  With minBarHeight unset, the natural logarithmic stack remains within the plot. */
  @property() scale: LyraLiteChartScale = 'linear';

  /** Alias of `scale` matching the value-axis setting on canvas charts. */
  @property({ attribute: 'scale-type' })
  get scaleType(): LyraLiteChartScale { return this.scale; }
  set scaleType(value: LyraLiteChartScale) { this.scale = value; }
  /** Suppresses `renderGrid()` entirely — no gridlines, no y-axis tick labels. x-axis category
   *  labels (rendered separately) are unaffected. Default `false` keeps the value axis. */
  @property({ type: Boolean, attribute: 'without-value-axis' }) withoutValueAxis = false;

  /** Which cartesian axes show tick labels and titles. */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value) } })
  axes: LyraChartGrid = 'both';

  /** Which visible cartesian axes draw grid lines. The x grid applies to categories. */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value, 'y') } })
  grid: LyraChartGrid = 'y';
  /** A pixel floor for a bar/stacked-segment's rendered height, for a nonzero value that would
   *  otherwise round to sub-pixel and become visually indistinguishable from absent (while still
   *  being focusable/tab-stoppable/announced) — a real accessibility/visibility gap for
   *  heterogeneous-magnitude stacked data. `type="bar"` only; a value of exactly `0` is unaffected
   *  (that's `skipZero`'s job, not this one's). Finite values are capped at 1,000,000px to keep
   *  derived SVG geometry practical. Unset (the default) uses `Math.max(0, y2 - y1)` exactly, with no floor. Authored floors can exceed the available plot height. Linear, square-root and
   *  logarithmic stacks push subsequent segments along their signed pixel cursor. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'min-bar-height' }) minBarHeight?: number;
  /** Category indexes to mark `data-selected` on bars and points across every dataset. The
   *  interactive point or category button exposes `aria-pressed="true"` for a selected index.
   *  An empty array (the default) selects no marks. Style the highlight
   *  via the `--lr-lite-chart-selected-outline-color` and
   *  `--lr-lite-chart-selected-outline-width` custom properties -- selectors such as
   *  `::part(bar)[data-selected]` and `::part(point)[data-selected]` are invalid CSS (Shadow Parts
   *  forbids an attribute selector after `::part()`), so the outline is
   *  painted inside the shadow root and exposed through that token. This component takes no opinion
   *  on what the highlight looks like, only which marks it applies to. */
  @property({ attribute: false }) selectedIndices: readonly number[] = [];
  /** The host `aria-label`, which names the chart ahead of every other source. Declared so a
   *  later change re-renders the `<svg>` name. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;
  /** Accessible chart name. A host `aria-label` wins. */
  @property() label: string | null = null;
  /** Optional accessible chart description. */
  @property() description: string | null = null;

  /** Enables drag, keyboard and reset gestures that zoom the category x axis of bar and line charts.
   *  Same name as `lr-chart`'s `zoomable`; this chart needs no peer dependency for it. */
  @property({ type: Boolean }) zoomable = false;

  /** The zoomed x window in inclusive original category indexes, or `null` for the resting view
   *  (`defaultWindow`, else the full range). A user zoom, pan or reset updates it unless the
   *  cancelable `lr-zoom` is prevented, so a host can treat it as controlled or uncontrolled.
   *  Programmatic writes are silent; endpoints clamp to the data, and a window covering every
   *  category shows the full range. Pie, doughnut and prepared ordered series ignore it. */
  @property({ attribute: false }) xRange: LyraChartCategoryRange | null = null;

  /** The resting x window shown while `xRange` is `null`, and the one `resetZoom()`, double-click
   *  and Escape return to: `{ last: n }` keeps the newest `n` categories in view (it slides as data
   *  is appended), a `{ startIndex, endIndex }` range stays on fixed indexes. `null` rests on the
   *  full range, as does a count or range covering every category or an invalid value. */
  @property({ attribute: false }) defaultWindow: LyraLiteChartDefaultWindow | null = null;

  /** Slides an applied `xRange` that ends on the newest category along with appended data
   *  (`appendData()` or longer `labels`/`datasets`), keeping its width, so a live chart keeps
   *  showing the latest stretch. The move is silent, like a programmatic write. Without it a
   *  window stays on its categories. It also keeps the newest entries of an over-long
   *  `labels`/`datasets` array instead of the first ones. */
  @property({ type: Boolean, attribute: 'follow-latest' }) followLatest = false;

  /** Shows an overview strip under bar and line category plots: a sparkline of the whole range with
   *  the current x window and two keyboard-operable handles (`role="slider"`) for its ends, plus a
   *  slider that pans the window. Works with or without `zoomable`, which gates the plot gestures. */
  @property({ type: Boolean, attribute: 'with-overview' }) withOverview = false;

  /** Anchor and moving end of a zoom selection in progress, as original category indexes. */
  @state() private pendingZoom: { anchor: number; focus: number } | null = null;
  private zoomDrag?: {
    pointerId: number; clientX: number; anchor: number; active: boolean;
    /** Set for a Shift+drag pan: the window it started from and the client pixels per category. */
    pan?: { start: number; end: number; pitch: number; moved: boolean };
  };
  /** Rendered category centres, in source order, for mapping a pointer to a category. */
  private zoomHitRows: readonly (readonly [index: number, x: number])[] = [];
  private zoomPlot = { x: 0, y: 0, width: 0, height: 0 };
  private suppressZoomClick = false;
  private cancelSuppressZoomClick?: () => void;
  private refocusAfterZoomReset = false;

  private clearSuppressZoomClick(): void {
    this.cancelSuppressZoomClick?.();
    this.cancelSuppressZoomClick = undefined;
    this.suppressZoomClick = false;
  }
  /** The category a keyboard pan revealed, focused once the panned window renders. */
  private zoomFocusTarget?: { datasetIndex: number; index: number };
  /** The record count the window last saw, so appended categories can slide a following window. */
  private zoomRecordCount = -1;
  private overviewDrag?: { pointerId: number; control: OverviewControl; clientX: number; start: number; end: number; rect: DOMRect };

  /** Whether the current chart shape can zoom its x axis at all. */
  private get zoomSupported(): boolean {
    return !this.polar && this.preparedModel?.kind !== 'series' && this.recordCount() > 1;
  }

  /** A category range clamped to `count` categories, or `null` for a missing or malformed one. */
  private clampZoomRange(range: unknown, count: number): ZoomSpan | null {
    if (!range || typeof range !== 'object' || count < 1) return null;
    const { startIndex, endIndex } = range as Partial<LyraChartCategoryRange>;
    const a = Math.trunc(finiteRange(Number(startIndex), 0, 0, count - 1));
    const b = Math.trunc(finiteRange(Number(endIndex), count - 1, 0, count - 1));
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }

  /** The resolved `defaultWindow`; `null` when it is unset, invalid or covers every category. */
  private defaultZoomWindow(count = this.recordCount()): ZoomSpan | null {
    const value: unknown = this.defaultWindow;
    if (!value || typeof value !== 'object' || count < 2 || this.polar || this.preparedModel?.kind === 'series') return null;
    let span: ZoomSpan | null;
    if ('last' in value) {
      const last = Math.trunc(finiteRange(Number((value as LyraLiteChartLastWindow).last), 0, 0, Number.MAX_SAFE_INTEGER));
      span = last > 0 ? { start: Math.max(0, count - last), end: count - 1 } : null;
    } else {
      span = this.clampZoomRange(value, count);
    }
    return span && !(span.start === 0 && span.end === count - 1) ? span : null;
  }

  /** The applied window, clamped to the data; `null` when it shows every category or is unsupported. */
  private zoomWindow(): ZoomSpan | null {
    if (this.polar || this.preparedModel?.kind === 'series') return null;
    const count = this.recordCount();
    if (count < 2) return null;
    const span = this.xRange && typeof this.xRange === 'object' ? this.clampZoomRange(this.xRange, count) : this.defaultZoomWindow(count);
    return !span || (span.start === 0 && span.end === count - 1) ? null : span;
  }

  /** Whether the shown window departs from the resting one, so a reset has somewhere to go. */
  private get zoomResettable(): boolean {
    if (!this.xRange || typeof this.xRange !== 'object') return false;
    const current = this.zoomWindow();
    const resting = this.defaultZoomWindow();
    return current?.start !== resting?.start || current?.end !== resting?.end;
  }

  private zoomLabel(index: number): string {
    const label = this.displayLabels[index];
    return typeof label === 'string' && label.trim() ? label : formatChartValue(index + 1, this.effectiveLocale);
  }

  private zoomRangeText(start: number, end: number): string {
    return this.localize('liteChartZoomRange', undefined, { start: this.zoomLabel(start), end: this.zoomLabel(end) });
  }

  /** Proposes a window through the cancelable `lr-zoom`, then applies it unless vetoed. A `null`
   *  range, or one covering every category, is the full range; `reset` returns to the resting view. */
  private requestZoom(range: LyraChartCategoryRange | null, options: { reset?: boolean; announce?: boolean } = {}): boolean {
    this.pendingZoom = null;
    const count = this.recordCount();
    const full = !range || (range.startIndex <= 0 && range.endIndex >= count - 1);
    const detail: LyraLiteChartZoomDetail = full
      ? { zoomed: false }
      : { zoomed: true, range: { startIndex: range.startIndex, endIndex: range.endIndex } };
    const event = this.emit('lr-zoom', detail, { cancelable: true });
    if (event.defaultPrevented) return false;
    // With a narrower resting window, the full range has to be stated explicitly.
    this.xRange = options.reset ? null
      : full ? (this.defaultZoomWindow(count) ? Object.freeze({ startIndex: 0, endIndex: count - 1 }) : null)
      : Object.freeze({ startIndex: range.startIndex, endIndex: range.endIndex });
    if (options.announce !== false) {
      this.announcements.announcePolite(full
        ? this.localize('liteChartZoomReset')
        : this.zoomRangeText(range.startIndex, range.endIndex));
    }
    return true;
  }

  /** Proposes the window `[start, end]` unless it is the one already shown. */
  private proposeZoomWindow(start: number, end: number, announce: boolean): boolean {
    const count = this.recordCount();
    const current = this.zoomWindow() ?? { start: 0, end: count - 1 };
    if (current.start === start && current.end === end) return false;
    return this.requestZoom({ startIndex: start, endIndex: end }, { announce });
  }

  private applyPendingZoom(): boolean {
    const pending = this.pendingZoom;
    this.pendingZoom = null;
    if (!pending || pending.anchor === pending.focus) return false;
    const start = Math.min(pending.anchor, pending.focus);
    const end = Math.max(pending.anchor, pending.focus);
    const count = this.recordCount();
    if (start === 0 && end === count - 1 && !this.zoomWindow()) return false;
    return this.requestZoom({ startIndex: start, endIndex: end });
  }

  /** Returns to the resting x window: `defaultWindow`, else the full range. Emits `lr-zoom` (with
   *  the resting window's range, or `{ zoomed: false }`) when the shown window differs from it. */
  resetZoom(): void {
    this.performZoomReset();
  }

  private performZoomReset(): boolean {
    this.pendingZoom = null;
    if (!this.zoomResettable) return false;
    // The reset control unmounts once the window clears; keep focus inside the chart instead of body.
    const fromResetButton = (this.renderRoot as ShadowRoot | undefined)?.activeElement?.getAttribute('part') === 'reset-zoom-button';
    const resting = this.defaultZoomWindow();
    const accepted = this.requestZoom(resting ? { startIndex: resting.start, endIndex: resting.end } : null, { reset: true });
    if (accepted && fromResetButton) this.refocusAfterZoomReset = true;
    return accepted;
  }

  /** Widens (`-1`) or narrows (`1`) the window by a factor of two around `centre`. */
  private stepZoom(direction: 1 | -1, centre?: number): void {
    const count = this.recordCount();
    const current = this.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = current.end - current.start + 1;
    const next = direction < 0 ? Math.min(count, width * 2) : Math.min(width, Math.max(2, Math.ceil(width / 2)));
    if (next === width) return;
    const middle = centre ?? (current.start + current.end) / 2;
    const start = Math.min(count - next, Math.max(0, Math.round(middle - (next - 1) / 2)));
    this.proposeZoomWindow(start, start + next - 1, true);
  }

  /** Follows appended categories: a following window that ended on the newest category keeps its
   *  width at the new end, and a window losing `dropped` leading categories moves with them. */
  private followZoomData(priorCount: number, count: number, dropped: number): void {
    const shown = this.xRange && typeof this.xRange === 'object' ? this.clampZoomRange(this.xRange, priorCount) : null;
    if (!shown || count < 1) return;
    let next: ZoomSpan | null;
    if (this.followLatest && shown.end === priorCount - 1 && count !== priorCount) {
      const width = shown.end - shown.start;
      next = shown.start === 0 ? { start: 0, end: count - 1 } : { start: Math.max(0, count - 1 - width), end: count - 1 };
    } else if (dropped > 0 && !(this.followLatest && shown.end === priorCount - 1)) {
      next = shown.end < dropped ? null : { start: Math.max(0, shown.start - dropped), end: shown.end - dropped };
    } else {
      return;
    }
    this.xRange = next ? Object.freeze({ startIndex: next.start, endIndex: next.end }) : null;
  }

  private setPendingZoom(anchor: number, focus: number): void {
    if (this.pendingZoom?.anchor === anchor && this.pendingZoom.focus === focus) return;
    this.pendingZoom = { anchor, focus };
  }

  /** The nearest rendered category to a pointer, or undefined outside the plot when `inside`. */
  private zoomIndexAt(event: PointerEvent | MouseEvent, inside: boolean): number | undefined {
    if (!this.zoomHitRows.length) return undefined;
    const position = this.pointerSvgPosition(event);
    if (!position) return undefined;
    const plot = this.zoomPlot;
    if (inside && (position.x < plot.x || position.x > plot.x + plot.width ||
      position.y < plot.y || position.y > plot.y + plot.height)) return undefined;
    let best = this.zoomHitRows[0]!;
    for (const row of this.zoomHitRows) {
      if (Math.abs(row[1] - position.x) < Math.abs(best[1] - position.x)) best = row;
    }
    return best[0];
  }

  /** Client pixels between adjacent categories of the rendered window, or 0 when unknown. */
  private zoomCategoryPitch(): number {
    const rows = this.zoomHitRows;
    const first = rows[0];
    const last = rows[rows.length - 1];
    const scale = this.svgEl?.getScreenCTM()?.a ?? 0;
    if (!first || !last || last[0] === first[0]) return 0;
    return Math.abs((last[1] - first[1]) / (last[0] - first[0]) * scale);
  }

  private onZoomPointerDown(event: PointerEvent): void {
    if (!this.zoomable || !this.zoomSupported || event.button !== 0 || !event.isPrimary) return;
    const anchor = this.zoomIndexAt(event, true);
    if (anchor === undefined) return;
    const shown = event.shiftKey ? this.zoomWindow() : null;
    const pitch = shown ? this.zoomCategoryPitch() : 0;
    this.zoomDrag = { pointerId: event.pointerId, clientX: event.clientX, anchor, active: false,
      ...(shown && pitch > 0 ? { pan: { start: shown.start, end: shown.end, pitch, moved: false } } : {}) };
  }

  private onZoomPointerMove(event: PointerEvent): void {
    const drag = this.zoomDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.abs(event.clientX - drag.clientX) < ZOOM_DRAG_THRESHOLD) return;
      drag.active = true;
      try { this.svgEl?.setPointerCapture(event.pointerId); } catch { /* the pointer already ended */ }
    }
    event.preventDefault();
    const pan = drag.pan;
    if (pan) {
      const count = this.recordCount();
      if (count < 2) return;
      // Dragging the content right reveals earlier categories, as a scrolled sheet would.
      const width = Math.min(count - 1, Math.max(0, pan.end - pan.start));
      const shift = Math.round((drag.clientX - event.clientX) / pan.pitch);
      const start = Math.max(0, Math.min(count - 1 - width, pan.start + shift));
      if (this.proposeZoomWindow(start, start + width, false)) pan.moved = true;
      return;
    }
    const focus = this.zoomIndexAt(event, false);
    if (focus !== undefined) this.setPendingZoom(drag.anchor, focus);
  }

  private onZoomPointerUp(event: PointerEvent): void {
    const drag = this.zoomDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.zoomDrag = undefined;
    if (!drag.active) return;
    // The release over a mark would otherwise activate it as a click.
    this.clearSuppressZoomClick();
    const view = this.ownerDocument?.defaultView;
    if (view) {
      this.suppressZoomClick = true;
      const handle = view.setTimeout(() => {
        this.cancelSuppressZoomClick = undefined;
        this.suppressZoomClick = false;
      }, 0);
      this.cancelSuppressZoomClick = () => view.clearTimeout(handle);
    }
    if (drag.pan) {
      const shown = this.zoomWindow();
      if (drag.pan.moved && shown) this.announcements.announcePolite(this.zoomRangeText(shown.start, shown.end));
      return;
    }
    this.applyPendingZoom();
  }

  private onZoomPointerCancel(event: PointerEvent): void {
    if (!this.zoomDrag || event.pointerId !== this.zoomDrag.pointerId) return;
    this.zoomDrag = undefined;
    this.pendingZoom = null;
  }

  private onZoomClickCapture(event: MouseEvent): void {
    if (!this.suppressZoomClick) return;
    this.clearSuppressZoomClick();
    event.stopPropagation();
    event.preventDefault();
  }

  private onZoomDoubleClick(event: MouseEvent): void {
    if (!this.zoomable || !this.zoomResettable) return;
    event.preventDefault();
    this.resetZoom();
  }

  private onZoomKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !(this.zoomable || this.withOverview)) return;
    if (event.key === 'Escape') {
      if (this.pendingZoom) {
        event.preventDefault();
        this.pendingZoom = null;
      } else if (this.zoomResettable && !isEditableKeyEventTarget(event)) {
        event.preventDefault();
        const hadFocusedMark = shadowFocusTarget(this)?.hasAttribute('data-mark-index') ?? false;
        if (this.performZoomReset() && hadFocusedMark) this.refocusMarkAfterUpdate = true;
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !this.zoomSupported || isEditableKeyEventTarget(event)) return;
    if (event.key !== '-' && event.key !== '+' && event.key !== '=') return;
    event.preventDefault();
    const focused = Number(shadowFocusTarget(this)?.getAttribute('data-index') ?? Number.NaN);
    this.stepZoom(event.key === '-' ? -1 : 1, event.key !== '-' && Number.isInteger(focused) ? focused : undefined);
  }

  /** Shift+arrows extend a selection from the focused category; Enter applies it. */
  private zoomKeyboard(event: KeyboardEvent, index: number): boolean {
    if (!this.zoomable || !this.zoomSupported || event.altKey || event.ctrlKey || event.metaKey) return false;
    if (!event.shiftKey) {
      if (event.key === 'Enter' && this.pendingZoom) {
        event.preventDefault();
        if (this.applyPendingZoom()) this.refocusMarkAfterUpdate = true;
        return true;
      }
      if (this.pendingZoom && event.key !== 'Escape') this.pendingZoom = null;
      return false;
    }
    const rows = this.recordSample().rowIndexes;
    if (!rows.length) return false;
    const pending = this.pendingZoom ?? { anchor: index, focus: index };
    const position = Math.max(0, rows.indexOf(pending.focus));
    // Category plots keep left-to-right order in every direction, so the arrows stay visual.
    let next: number;
    if (event.key === 'ArrowRight') next = rows[Math.min(rows.length - 1, position + 1)]!;
    else if (event.key === 'ArrowLeft') next = rows[Math.max(0, position - 1)]!;
    else if (event.key === 'Home') next = rows[0]!;
    else if (event.key === 'End') next = rows[rows.length - 1]!;
    else return false;
    event.preventDefault();
    this.setPendingZoom(pending.anchor, next);
    const start = Math.min(pending.anchor, next);
    const end = Math.max(pending.anchor, next);
    this.announcements.announcePolite(this.localize('liteChartZoomSelection', undefined,
      { start: this.zoomLabel(start), end: this.zoomLabel(end) }));
    return true;
  }

  /** At the first or last rendered mark, ArrowLeft/ArrowRight pan the zoomed window one category and
   *  Home/End pan it to the start or end of the data; the revealed category takes focus. */
  private zoomPanKeyboard(event: KeyboardEvent, mark: InteractiveMark | undefined): boolean {
    if (!this.zoomable || !mark || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false;
    const shown = this.zoomWindow();
    if (!shown) return false;
    const count = this.recordCount();
    const width = shown.end - shown.start;
    const forward = event.key === 'ArrowRight' || event.key === 'End';
    const wanted = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 - width : shown.start + (forward ? 1 : -1);
    const start = Math.min(count - 1 - width, Math.max(0, wanted));
    if (start === shown.start) return false;
    event.preventDefault();
    if (this.proposeZoomWindow(start, start + width, true)) {
      this.zoomFocusTarget = { datasetIndex: mark.datasetIndex, index: forward ? start + width : start };
    }
    return true;
  }

  private overviewKeyDown(event: KeyboardEvent, control: OverviewControl): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const count = this.recordCount();
    if (count < 2) return;
    const shown = this.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = shown.end - shown.start;
    const page = Math.max(1, Math.round(count / 10));
    // The strip paints left-to-right like the category plot above it, so the arrows stay visual.
    const steps: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: page, PageDown: -page };
    const step = steps[event.key];
    let { start, end } = shown;
    if (control === 'start') {
      const maxStart = Math.max(shown.start, end - 1);
      start = event.key === 'Home' ? 0 : event.key === 'End' ? maxStart : step === undefined ? Number.NaN : start + step;
      start = Math.max(0, Math.min(maxStart, start));
    } else if (control === 'end') {
      const minEnd = Math.min(shown.end, start + 1);
      end = event.key === 'Home' ? minEnd : event.key === 'End' ? count - 1 : step === undefined ? Number.NaN : end + step;
      end = Math.min(count - 1, Math.max(minEnd, end));
    } else {
      const maxStart = Math.max(0, count - 1 - width);
      start = event.key === 'Home' ? 0 : event.key === 'End' ? maxStart : step === undefined ? Number.NaN : start + step;
      start = Math.max(0, Math.min(maxStart, start));
      end = start + width;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) return;
    event.preventDefault();
    this.proposeZoomWindow(start, end, false);
  }

  private onOverviewPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary) return;
    const strip = event.currentTarget as HTMLElement;
    const rect = strip.getBoundingClientRect();
    const count = this.recordCount();
    if (!rect.width || count < 2) return;
    const part = (event.target as Element | null)?.closest?.('[part]')?.getAttribute('part') ?? '';
    let control: OverviewControl = part.includes('overview-handle-start') ? 'start'
      : part.includes('overview-handle-end') ? 'end' : 'window';
    let shown = this.zoomWindow() ?? { start: 0, end: count - 1 };
    if (!part.includes('overview-window') && control === 'window') {
      // A press on the track outside the window centres the window there, then drags it.
      const width = shown.end - shown.start;
      const index = Math.floor((event.clientX - rect.left) / rect.width * count);
      const start = Math.min(count - 1 - width, Math.max(0, index - Math.floor(width / 2)));
      this.proposeZoomWindow(start, start + width, false);
      shown = this.zoomWindow() ?? { start: 0, end: count - 1 };
      control = 'window';
    }
    event.preventDefault();
    try { strip.setPointerCapture(event.pointerId); } catch { /* the pointer already ended */ }
    this.overviewDrag = { pointerId: event.pointerId, control, clientX: event.clientX, start: shown.start, end: shown.end, rect };
  }

  private onOverviewPointerMove(event: PointerEvent): void {
    const drag = this.overviewDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const count = this.recordCount();
    if (count < 2 || !drag.rect.width) return;
    // Relative to the press, so a handle pushed out beside a narrow window does not jump to the pointer.
    const shift = Math.round((event.clientX - drag.clientX) / drag.rect.width * count);
    const dragEnd = Math.max(0, Math.min(count - 1, drag.end));
    const dragStart = Math.max(0, Math.min(dragEnd, drag.start));
    if (drag.control === 'start') {
      const maxStart = Math.max(dragStart, dragEnd - 1);
      this.proposeZoomWindow(Math.max(0, Math.min(maxStart, dragStart + shift)), dragEnd, false);
    } else if (drag.control === 'end') {
      const minEnd = Math.min(dragEnd, dragStart + 1);
      this.proposeZoomWindow(dragStart, Math.min(count - 1, Math.max(minEnd, dragEnd + shift)), false);
    } else {
      const width = Math.min(count - 1, Math.max(0, dragEnd - dragStart));
      const start = Math.max(0, Math.min(count - 1 - width, dragStart + shift));
      this.proposeZoomWindow(start, start + width, false);
    }
  }

  private onOverviewPointerEnd(event: PointerEvent): void {
    if (this.overviewDrag?.pointerId === event.pointerId) this.overviewDrag = undefined;
  }

  private overviewPathsMemo?: {
    datasets: readonly unknown[];
    seriesIndexes: readonly number[];
    count: number;
    paths: readonly string[];
  };
  private readonly onZoomClickCaptureListener = {
    handleEvent: (event: MouseEvent) => this.onZoomClickCapture(event),
    capture: true,
  };

  /** The overview strip: a whole-range sparkline, the shown window and its three sliders. */
  private renderOverview(count: number, plotX: number, plotW: number): TemplateResult | typeof nothing {
    if (!this.withOverview || !this.zoomSupported) return nothing;
    const shown = this.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = shown.end - shown.start;
    const percent = (value: number) => `${(value / count) * 100}%`;
    // The handles keep one and a half hit targets between their centres: a narrower window pushes
    // them apart around its middle (inside the strip), so each stays separately grabbable and the
    // window's own middle stays free to drag. The window itself, the slider values and the keyboard
    // keep the exact categories.
    const middle = percent((shown.start + shown.end + 1) / 2);
    const startLeft = `clamp(0%, min(${percent(shown.start)}, ${middle} - var(--lr-icon-button-size) * 0.75), 100% - var(--lr-icon-button-size) * 1.5)`;
    const endLeft = `clamp(var(--lr-icon-button-size) * 1.5, max(${percent(shown.end + 1)}, ${middle} + var(--lr-icon-button-size) * 0.75), 100%)`;
    const sample = this.recordSample();
    const displayDatasets = this.displayDatasets;
    const seriesIndexes = sample.seriesIndexes;
    let paths: readonly string[];
    const memo = this.overviewPathsMemo;
    if (
      memo &&
      memo.datasets === displayDatasets &&
      memo.count === count &&
      memo.seriesIndexes.length === seriesIndexes.length &&
      memo.seriesIndexes.every((index, i) => index === seriesIndexes[i])
    ) {
      paths = memo.paths;
    } else {
      const bucket = Math.max(1, Math.ceil(count / OVERVIEW_BUCKETS));
      const series = seriesIndexes.map(index => displayDatasets[index]!.data);
      let lo = Number.POSITIVE_INFINITY;
      let hi = Number.NEGATIVE_INFINITY;
      for (const data of series) {
        for (const value of data) {
          if (typeof value === 'number' && Number.isFinite(value)) { lo = Math.min(lo, value); hi = Math.max(hi, value); }
        }
      }
      // A 10% inset keeps the extremes' strokes inside the strip.
      const y = (value: number) => hi > lo ? Number((90 - domainFraction(value, lo, hi) * 80).toFixed(2)) : 50;
      paths = Number.isFinite(lo) ? series.map(data => {
        let d = '';
        let pen = false;
        for (let first = 0; first < count; first += bucket) {
          let min: number | undefined;
          let max: number | undefined;
          for (let i = first; i < Math.min(count, first + bucket); i++) {
            const value = data[i];
            if (typeof value !== 'number' || !Number.isFinite(value)) continue;
            min = min === undefined ? value : Math.min(min, value);
            max = max === undefined ? value : Math.max(max, value);
          }
          if (min === undefined || max === undefined) { pen = false; continue; }
          const x = first + Math.min(bucket, count - first) / 2;
          d += `${pen ? 'L' : 'M'}${x} ${y(min)}`;
          if (max !== min) d += `L${x} ${y(max)}`;
          pen = true;
        }
        return d;
      }).filter(Boolean) : [];
      this.overviewPathsMemo = { datasets: displayDatasets, seriesIndexes, count, paths };
    }
    return html`<div
      part="overview"
      ?data-forced-colors=${this.forcedColors()}
      style=${styleMap({ 'margin-left': `${plotX}px`, 'inline-size': `${Math.max(0, plotW)}px` })}
      @pointerdown=${this.onOverviewPointerDown}
      @pointermove=${this.onOverviewPointerMove}
      @pointerup=${this.onOverviewPointerEnd}
      @pointercancel=${this.onOverviewPointerEnd}
    >
      <svg part="overview-track" aria-hidden="true" viewBox="0 0 ${count} 100" preserveAspectRatio="none">
        ${guard([paths], () => paths.map(d => svg`<path part="overview-line" d=${d}></path>`))}
      </svg>
      <div
        part="overview-handle overview-handle-start"
        role="slider"
        tabindex="0"
        aria-label=${this.localize('liteChartOverviewStart')}
        aria-valuemin="0"
        aria-valuemax=${Math.max(shown.start, shown.end - 1)}
        aria-valuenow=${shown.start}
        aria-valuetext=${this.zoomLabel(shown.start)}
        style=${styleMap({ left: startLeft })}
        @keydown=${(event: KeyboardEvent) => this.overviewKeyDown(event, 'start')}
      ></div>
      <!-- hit-area-exempt: the window's painted width is the data window it represents; the two
        handles beside it keep the --lr-icon-button-size floor and drive the same range. -->
      <div
        part="overview-window"
        role="slider"
        tabindex="0"
        aria-label=${this.localize('liteChartOverviewWindow')}
        aria-valuemin="0"
        aria-valuemax=${Math.max(0, count - 1 - width)}
        aria-valuenow=${shown.start}
        aria-valuetext=${this.zoomRangeText(shown.start, shown.end)}
        style=${styleMap({ left: percent(shown.start), width: percent(width + 1) })}
        @keydown=${(event: KeyboardEvent) => this.overviewKeyDown(event, 'window')}
      ></div>
      <div
        part="overview-handle overview-handle-end"
        role="slider"
        tabindex="0"
        aria-label=${this.localize('liteChartOverviewEnd')}
        aria-valuemin=${Math.min(shown.end, shown.start + 1)}
        aria-valuemax=${count - 1}
        aria-valuenow=${shown.end}
        aria-valuetext=${this.zoomLabel(shown.end)}
        style=${styleMap({ left: endLeft })}
        @keydown=${(event: KeyboardEvent) => this.overviewKeyDown(event, 'end')}
      ></div>
    </div>`;
  }

  /** Instance-unique prefix for the forced-colors `<pattern>` ids this chart's marks reference. */
  private forcedColorPatternId = nextId('lite-chart-pattern');
  private descriptionId = nextId('lite-chart-description');

  @state() private plotWidth = 0;
  @state() private plotHeight = 0;
  /** Browser-only fit measurement begins after the first hydrated render so the server fallback
   * stays structurally identical during hydration. */
  @state() private fitMeasurementAvailable = false;
  private keepHydratedFitGeometry = false;
  /** One roving tab stop across all bar/point marks. */
  private _activeMarkIndex = 0;
  private get activeMarkIndex(): number { return this._activeMarkIndex; }
  private set activeMarkIndex(index: number) {
    if (index === this._activeMarkIndex) return;
    this.renderRoot?.querySelector(`[data-mark-index="${this._activeMarkIndex}"]`)?.setAttribute('tabindex', '-1');
    this._activeMarkIndex = index;
    this.renderRoot?.querySelector(`[data-mark-index="${index}"]`)?.setAttribute('tabindex', '0');
  }

  private bandRanges: ReturnType<typeof resolveCategoryBands> = [];
  private syncPlot = { y: 0, height: 0 };
  private syncCategoryPositions = new Map<number, number>();

  @query('svg') private svgEl?: SVGSVGElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private resizeObserver?: ResizeObserver;
  private resizeObserverDocument?: Document;
  private resizeObserverTarget?: SVGSVGElement;
  private resizeObserverGeneration = 0;
  private measuredLabelTargets = new Set<SVGTextElement>();
  private readonly measuredLabelFrame = new OwnedFrame(this);
  private axisTitleFits = new WeakMap<SVGTextElement, {
    source: string; extent: number; display: string; width: number;
  }>();
  private readonly themeWatcher = new ThemeWatcher(this, () => this.requestUpdate());
  private refocusMarkAfterUpdate = false;
  private refocusChartAfterUpdate = false;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private lastDataTruncationAnnouncement = '';
  /** Gates the sampling notice so an initially supplied large dataset is described, not announced. */
  private isMounting = true;

  /**
   * Appends one streamed category to every series and keeps a rolling window of the newest
   * `maxPoints` categories. The window never exceeds the `datasets` bound (10,000 values per
   * series, fewer when more than four series share 45,000 values; 200,000 per series and
   * 1,000,000 in all while `zoomable` or `with-overview`), which is also the default.
   * This is a controlled convenience method: it replaces `labels`/`datasets` with new arrays, so a
   * host can listen for the property update or continue treating the chart as a normal controlled
   * component. Work is O(retained window). Missing series values become `null` rather than shifting alignment.
   * When the window drops categories, index-based properties follow their categories: numeric
   * `selectedIndices`, `missingCategories` and `categoryBands` endpoints and x-axis `annotations`
   * shift down by the dropped count, and entries left entirely outside the window are removed.
   * Visually hidden multi-series table formatting coalesces until idle (at most 250 ms); visible
   * tables, single-series lists, keyboard summaries and exports always use current data.
   * Inactive while preparedData is supplied.
   */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    if (this.preparedData !== null) return;
    this.deferStreamedTable();
    this.streamingTableUpdate = true;
    const priorCount = this.recordCount();
    try {
      // Without follow-latest the snapshots keep the FIRST entries of an over-long assignment, so
      // streaming past the bound would freeze on the oldest categories; the window drops the oldest.
      const bound = chartSeriesValueLimit(this.datasets.length, 1, this.inputAdmissionMode().long);
      const requested = Math.max(0, finiteCount(maxPoints, 0));
      const limit = requested > 0 ? Math.min(requested, bound) : bound;
      let domainLength = this.labels.length;
      for (const series of this.datasets) domainLength = Math.max(domainLength, series.data.length);
      const retained = Math.min(domainLength + 1, limit);
      const start = domainLength + 1 - retained;
      const labels = new Array<string>(retained);
      for (let i = 0; i < retained - 1; i++) labels[i] = this.labels[start + i] ?? '';
      labels[retained - 1] = label;
      // The window below is within the bound and aligned, so it is the admitted input from here on.
      this.seriesExtent = { count: this.datasets.length, domain: retained };
      this.inputOffsets.datasets = 0;
      this.inputSources.delete('datasets');
      this.labels = labels;
      const previous = this._datasets;
      this._datasets = Object.freeze(previous.map((series, index) => {
        const data = new Array<number | null>(retained);
        for (let i = 0; i < retained - 1; i++) data[i] = start + i < series.data.length ? series.data[start + i]! : null;
        // Only the appended payload crosses the ownership boundary; retained values are already owned.
        data[retained - 1] = snapshotPublicCollection(values[index] ?? null, this.ownerDocument?.defaultView) as number | null;
        const colors = start && Array.isArray(series.colors) ? Object.freeze(series.colors.slice(start)) : series.colors;
        return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: Object.freeze(data) });
      }));
      this.datasetsSources.isRebind('datasets', this._datasets, previous);
      this.datasetsTruncated = false;
      this.requestUpdate('datasets', previous);
      if (start > 0) this.shiftIndexedProperties(start);
      // The x window follows its categories here, where the dropped count is known.
      this.followZoomData(priorCount, retained, start);
      this.zoomRecordCount = retained;
    } finally {
      this.streamingTableUpdate = false;
    }
  }

  /**
   * Keeps index-based properties on the same categories after `appendData()` drops `dropped` of
   * the oldest ones: numeric `selectedIndices`, `missingCategories` and `categoryBands` endpoints,
   * and x-axis `annotations`, move down with their categories. Entries whose categories all left
   * the window are removed; label and category-ID references are untouched. Each property is
   * reassigned only when something changed.
   */
  private shiftIndexedProperties(dropped: number): void {
    const shift = (value: number) => value - dropped;
    if (this.selectedIndices.some(index => typeof index === 'number')) {
      this.selectedIndices = this.selectedIndices
        .filter(index => typeof index === 'number' && Number.isFinite(index) && index >= dropped)
        .map(shift);
    }
    if (Array.isArray(this.missingCategories) && this.missingCategories.some(entry => typeof entry === 'number')) {
      this.missingCategories = this.missingCategories.flatMap(entry =>
        typeof entry !== 'number' ? [entry] : entry >= dropped ? [shift(entry)] : []);
    }
    if (Array.isArray(this.categoryBands) && this.categoryBands.some(band => typeof band?.start === 'number' || typeof band?.end === 'number')) {
      this.categoryBands = this.categoryBands.flatMap(band => {
        if (!band || (typeof band.start !== 'number' && typeof band.end !== 'number')) return [band];
        if (typeof band.end === 'number' && band.end < dropped) return [];
        return [{
          ...band,
          ...(typeof band.start === 'number' ? { start: Math.max(0, shift(band.start)) } : {}),
          ...(typeof band.end === 'number' ? { end: shift(band.end) } : {}),
        }];
      });
    }
    const annotations = this.resolvedAnnotations();
    if (annotations.some(annotation => annotation.axis === 'x')) {
      this.annotations = annotations.flatMap(annotation => {
        if (annotation.axis !== 'x') return [annotation];
        if (annotation.value !== undefined) {
          return annotation.value < dropped ? [] : [{ ...annotation, value: shift(annotation.value) }];
        }
        if (annotation.to === undefined || annotation.from === undefined || annotation.to < dropped) return [];
        return [{ ...annotation, from: shift(annotation.from), to: shift(annotation.to) }];
      });
    }
  }

  private readonly snapshots = new PngSnapshotController();

  /**
   * Renders the current plot, data and theme to a PNG data URL on a detached canvas, preserving
   * page focus, scroll position and the live SVG. It waits for pending updates first. Omitted
   * dimensions use the rendered plot size at one device pixel per CSS pixel; a supplied size
   * scales the current view uniformly and centres it rather than re-laying it out. `background`
   * paints a resolved CSS color under the image (transparent when omitted) and `includeLegend`
   * appends the rendered legend below the plot. Colors are the computed theme values and text
   * uses the document's loaded fonts; a web font still loading paints in its fallback. Slotted center content
   * and the overview strip are not reproduced. Rejects with
   * `InvalidStateError` for a disconnected chart, unavailable data or a plot without a layout
   * box, `NotSupportedError` where the browser cannot rebuild SVG geometry, `RangeError` for
   * invalid dimensions or background, and `OperationError` when the canvas cannot draw or encode.
   */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    return this.snapshots.capture(this, options, {
      ready: async () => {
        await this.updateComplete;
        if (this.svgEl && this.awaitingFitMeasurement() && svgRasterBox(this.svgEl)) {
          // A first update can mount the sized viewport before ResizeObserver delivers its
          // content box. Render the marks at that allocation before reading their geometry.
          const style = this.ownerDocument.defaultView!.getComputedStyle(this.svgEl);
          this.plotWidth = finiteNumber(Number.parseFloat(style.inlineSize), 0);
          this.plotHeight = finiteNumber(Number.parseFloat(style.blockSize), 0);
          await this.updateComplete;
        }
        if (this.loading || this.preparedInvalid || this.preparedPending || this.preparedRequestFailed || !this.svgEl) {
          throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
        }
        if (this.awaitingFitMeasurement() || !svgRasterBox(this.svgEl)) throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
        return svgRasterSupported(this.svgEl) ? this.svgEl : undefined;
      },
      allocation: () => this.svgEl && svgRasterBox(this.svgEl),
      draw: (svg, canvas, encode) => {
        const context = canvas.getContext('2d');
        if (!context) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
        paintSvgToCanvas(svg, context, canvas.width, canvas.height);
        return encode();
      },
      legend: async (): Promise<SnapshotLegendCompositor> => (await import('./chart-snapshot-legend.js')).appendSnapshotLegend,
    });
  }

  /**
   * Returns a spreadsheet-safe CSV snapshot over the complete canonical record domain: the
   * greatest of the label count and every series' data count. Missing labels and values become
   * empty aligned cells, so a longer or ragged series is never truncated or shifted. Prepared
   * ordered series export each displayed observation on a separate row, with original index
   * and coordinates in its label and empty cells for other series. No source read is started.
   * `options.delimiter` (default `,`; `'auto'` follows the effective locale), `options.decimal`
   * (`'.'`, `','` or `'auto'`; defaults to `'auto'` with the auto delimiter, else `'.'`) and
   * `options.lineEnding` (default CRLF) shape the CSV text; SVG and PNG ignore them. `'png'`
   * returns a PNG data URL of the rendered plot at its CSS size times `devicePixelRatio`, with a
   * transparent background; it is empty while an update is pending, before the plot has a layout
   * box, or when the browser cannot draw or encode it. Use `snapshotPng()` for a settled, sized or
   * backgrounded image.
   */
  exportData(format: LyraLiteChartExportFormat, options: LyraCsvTextOptions = {}): string {
    if (format === 'png') {
      if (this.isUpdatePending || this.awaitingFitMeasurement() || !this.svgEl || this.loading || this.preparedPending || this.preparedRequestFailed) return '';
      try { return rasterizeSvgPng(this.svgEl, this.ownerDocument.defaultView?.devicePixelRatio || 1); }
      catch { return ''; }
    }
    if (format === 'svg') {
      const XMLSerializerCtor = this.ownerDocument?.defaultView?.XMLSerializer;
      if (!this.svgEl || typeof XMLSerializerCtor !== 'function') return '';
      return new XMLSerializerCtor().serializeToString(this.svgEl);
    }
    this.refreshPreparedModel();
    const csv = resolveCsvTextOptions(options, this.effectiveLocale);
    const datasets = this.displayDatasets;
    const labels = this.displayLabels;
    const formatter = this.formatter;
    const header = csvRow(['label', ...datasets.map((series) => series.label)], csv);
    if (this.preparedModel?.kind === 'series') {
      const rows: string[] = [];
      const pointLabels = this.preparedModel.series.map((series, datasetIndex) =>
        series.samples.map((point, index) => point && point.y !== null ? this.datumLabel(datasetIndex, index) : ''));
      this.preparedModel.series.forEach((entry, datasetIndex) => entry.samples.forEach((point, index) => {
        if (!point || point.y === null) return;
        const label = pointLabels[datasetIndex]![index]!;
        const value = callerFormatterCell(formatter, { value: point.y, surface: 'export', datasetIndex, index,
          label, seriesLabel: entry.label, axis: 'y' }) ?? point.y;
        rows.push(csvRow([label, ...datasets.map((_series, position) => position === datasetIndex ? value : '')], csv));
      }));
      return csvLines([header, ...rows], csv);
    }
    const canonicalCategories = this.preparedModel?.kind === 'categories' ? this.preparedModel.series : undefined;
    const rows = Array.from({ length: this.recordCount() }, (_, index) => {
      const label = labels[index] ?? '';
      return csvRow([
        label,
        ...datasets.map((series, datasetIndex) => {
          const value = canonicalCategories ? canonicalCategories[datasetIndex]!.values[index] : series.data[index];
          return typeof value === 'number' && Number.isFinite(value)
            ? callerFormatterCell(formatter, {
                value,
                surface: 'export',
                datasetIndex,
                index,
                label,
                seriesLabel: series.label,
                axis: 'y',
              }) ?? value
            : '';
        }),
      ], csv);
    });
    return csvLines([header, ...rows], csv);
  }

  /**
   * Returns the rendered plot as a standalone SVG document that renders the same in isolation, for
   * a file download, an image viewer or a design tool. `exportData('svg')` returns the raw rendered
   * markup, which references the theme tokens and only paints inside this component's stylesheet;
   * here the live computed paint (fill, stroke, opacity, stroke width and dashes) and typography
   * (font family, size, weight, text fill and anchor) are written onto every element as concrete
   * presentation attributes, `style` attributes and their `var()` references are dropped, and the
   * root carries `xmlns`, its rendered `width`/`height` and a `viewBox`. The live plot is not
   * modified; web fonts are named, not embedded. Returns `''` before the plot renders or when the
   * browser cannot serialize it.
   */
  exportStandaloneSvg(): string {
    const XMLSerializerCtor = this.ownerDocument?.defaultView?.XMLSerializer;
    if (!this.svgEl || typeof XMLSerializerCtor !== 'function') return '';
    return serializeStandaloneSvg(this.svgEl);
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (oldValue !== value && (name === 'style' || name === 'class')) {
      this.fitAxisTitles();
      this.fitCategoryLabels();
      this.fitPlotLabels();
    }
  }

  /**
   * Synchronizes the visible active category with categorical vertical bar/line charts in the
   * same owner document. Trimmed, case-sensitive groups match exact nonempty category labels.
   * Duplicate labels choose the first eligible recipient category; unique labels are recommended.
   * Peer updates are visual only and never move focus, announce, activate or select data.
   */
  @property({ attribute: 'sync-group' }) syncGroup = '';

  /** Suppresses native mark titles and synchronized tooltips. Accessible names and crosshairs remain. */
  @property({ type: Boolean, attribute: 'without-tooltip' }) withoutTooltip = false;

  private markTitle(text: string) {
    return this.withoutTooltip || this.chartSync.enabled ? nothing : nativeSvgTitle(text);
  }

  // @renderController LazyChartSyncController
  private readonly chartSync = new LazyChartSyncController(this, (label, index) => this.syncPresentation(label, index), undefined,
    (target) => target.nodeType === 1 && (target as Element).hasAttribute('data-mark-index'),
    () => this.requestUpdate());

  override connectedCallback(): void {
    super.connectedCallback();
    // A same-task DOM move keeps the prepared model, any revealed point and the observers. It renders
    // nothing, so rebind the shared crosshair to the scrolling roots of the new position here.
    if (this.detached.cancel()) {
      if (this.chartSync.enabled) this.chartSync.update(this.syncGroup, true);
      return;
    }
    // Rejoin the document's synchronization group even when a surviving SVG keeps the same size.
    this.requestUpdate();
    this.armResizeObserver();

  }

  private armResizeObserver(): void {
    const target = this.svgEl;
    const ownerDocument = this.ownerDocument;
    if (!this.isConnected || !target) return;
    if (
      this.resizeObserver &&
      this.resizeObserverDocument === ownerDocument &&
      this.resizeObserverTarget === target
    ) {
      return;
    }
    this.resetResizeObserver();
    const ResizeObserverCtor = ownerDocument.defaultView?.ResizeObserver;
    if (!ResizeObserverCtor) return;
    const generation = this.resizeObserverGeneration;
    const observer = new ResizeObserverCtor((entries) => {
      if (
        this.resizeObserver !== observer ||
        this.resizeObserverGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument ||
        this.resizeObserverTarget !== target
      ) {
        return;
      }
      let svgEntry: ResizeObserverEntry | undefined;
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i]!.target === target) { svgEntry = entries[i]; break; }
      }
      if (svgEntry) {
        const box = svgEntry.contentBoxSize?.[0];
        const { width, height } = box
          ? { width: box.inlineSize, height: box.blockSize }
          : target.getBoundingClientRect();
        if (!this.keepHydratedFitGeometry || (width > 0 && height > 0)) {
          this.keepHydratedFitGeometry = false;
          this.plotWidth = width;
          this.plotHeight = height;
        }
        // Do not fit here: plotWidth/plotHeight just changed, but the DOM (the
        // `data-title-extent`/tick geometry a fit pass reads) still reflects the previous,
        // not-yet-rerendered frame until Lit's async update lands. updated() (below) already
        // unconditionally re-fits once that render settles, so an immediate call here would
        // only ever ride stale pre-render geometry and duplicate that work.
      }
      if (entries.some((entry) => this.measuredLabelTargets.has(entry.target as SVGTextElement))) {
        this.queueMeasuredLabelFit();
      }
    });
    this.resizeObserver = observer;
    this.resizeObserverDocument = ownerDocument;
    this.resizeObserverTarget = target;
    // A reconnect re-creates the observer above but the `<svg>` render root
    // content survives across disconnect/reconnect (Lit doesn't tear down the
    // shadow root) — re-observe it here (firstUpdated() only ever runs once,
    // on the very first render, so it can't be relied on for a reconnect).
    if (target) observer.observe(target);
    this.syncMeasuredLabelTargets();
  }

  private readonly detached = new DeferredTeardown(() => this.teardownConnection());

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.snapshots.disconnect();
    this.detached.schedule();
  }

  private teardownConnection(): void {
    if (this.comparisonBounds) this.showTimeReading();
    this.clearSuppressZoomClick();
    this.zoomDrag = undefined;
    this.overviewDrag = undefined;
    this.zoomFocusTarget = undefined;
    this.refocusMarkAfterUpdate = false;
    this.refocusChartAfterUpdate = false;
    this.refocusAfterZoomReset = false;
    this.pendingZoom = null;
    this.preparedRequests.refresh();
    this.preparedModel = this.preparedBaseModel = undefined;
    this.preparedEffective = undefined;
    this.preparedDirty = true;
    this.clearDeferredTable();
    this.chartSync.disconnect();
    this.lastDataTruncationAnnouncement = '';
    this.isMounting = true;
    this.resetResizeObserver();
    // An update already queued before this deferred release has consumed its dirty flag; rebuild
    // the base model from the retained input so a detached chart still exports its data.
    this.requestUpdate('preparedView', null);
  }

  override adoptedCallback(): void {
    this.detached.flush();
    this.preparedRequests.adopted();
    this.clearDeferredTable();
    this.chartSync.disconnect();
    super.adoptedCallback();
    this.requestUpdate();
    this.resetResizeObserver();
    this.announcements.adopted();
    if (this.isConnected) this.themeWatcher.hostConnected();
    else this.themeWatcher.hostDisconnected();
    this.refreshFitMeasurementAvailability();

  }


  private resetResizeObserver(): void {
    this.measuredLabelFrame.cancel();
    this.measuredLabelTargets.clear();
    this.resizeObserverGeneration += 1;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.resizeObserverDocument = undefined;
    this.resizeObserverTarget = undefined;
  }

  // The first draw is queued because connectedCallback() fires *before* Lit's
  // first render, so on
  // the very first mount `this.svgEl` (a `@query('svg')`) is still
  // undefined there and its guarded `observe()` call is a no-op — verified
  // empirically: deleting firstUpdated() here hung every existing test that
  // waits for the ResizeObserver's initial measurement. firstUpdated() runs
  // once, after that first render, and is what actually arms the observer
  // for the initial mount; connectedCallback()'s own observe() call (added
  // above) only ever succeeds on a *reconnect*, when the shadow DOM (and
  // svgEl) already exists from before the disconnect. Together the two
  // cover first-mount and reconnect without ever double-observing the same
  // element from the same callback path.
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.armResizeObserver();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('zoomable') || changed.has('withOverview') || changed.has('followLatest') || changed.has('timeAxis')) this.readmitInputs();
    this.refreshPreparedModel();
    // Native SVG titles depend on subscription state. Prepare transitions before rendering so
    // the controller's synchronous notification joins this update; geometry refresh stays below
    // in updated(), after the current mark positions have been rendered.
    const shouldSync = !this.loading && !this.preparedInvalid && this.preparedModel?.kind !== 'series' && this.isConnected && typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '';
    if (this.chartSync.enabled !== shouldSync) this.chartSync.update(this.syncGroup, shouldSync);
    // A browser-only mount can wait for ResizeObserver before drawing coordinate-based geometry.
    // A hydrated mount keeps its server geometry until the actual measurement arrives. The
    // browser seed alone can run first, and must not blank the adopted marks and tick nodes.
    if (!this.hasUpdated) this.keepHydratedFitGeometry = this.renderSlotPresence(false);
    this.seedFirstRenderState(() => {
      this.refreshFitMeasurementAvailability();
    });
    const marksChanged = this.preparedChanged || markKeys.some(name => changed.has(name));
    const recordCount = this.recordCount();
    if (marksChanged && !changed.has('xRange') && this.zoomRecordCount > 0 && recordCount !== this.zoomRecordCount) {
      this.followZoomData(this.zoomRecordCount, recordCount, 0);
    }
    this.zoomRecordCount = recordCount;
    // A selection or drag in progress names categories of the previous data or window.
    if ((marksChanged || changed.has('zoomable')) && !changed.has('pendingZoom') && this.pendingZoom) this.pendingZoom = null;
    if (!this.zoomable || !this.zoomSupported || (marksChanged && !changed.has('xRange'))) this.zoomDrag = undefined;
    if (!this.withOverview || !this.zoomSupported || (marksChanged && !changed.has('xRange'))) this.overviewDrag = undefined;
    if (!marksChanged) return;
    const active = shadowFocusTarget(this) ?? null;
    const hadFocusedMark = active?.hasAttribute('data-mark-index') ?? false;
    const priorPosition = Number(active?.getAttribute('data-mark-index') ?? this.activeMarkIndex);
    const datasetAttribute = active?.getAttribute('data-dataset-index');
    const indexAttribute = active?.getAttribute('data-index');
    const datasetIndex = datasetAttribute == null ? -1 : Number(datasetAttribute);
    const index = Number(indexAttribute);
    const marks = this.navigationMarks();
    const sameIdentity =
      hadFocusedMark && indexAttribute !== null && indexAttribute !== undefined
        ? marks.findIndex(
            (mark) => mark.index === index && (this.categoryInteraction || datasetAttribute == null || mark.datasetIndex === datasetIndex),
          )
        : -1;
    this.activeMarkIndex = marks.length
      ? sameIdentity >= 0
        ? sameIdentity
        : Math.min(Math.max(priorPosition, 0), marks.length - 1)
      : 0;
    this.refocusMarkAfterUpdate = hadFocusedMark && marks.length > 0;
    this.refocusChartAfterUpdate = hadFocusedMark && marks.length === 0;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('preparedData') || changed.has('timeComparison') || changed.has('hiddenDatasets') || changed.has('preparedView')) this.showTimeReading();
    const wasMounting = this.isMounting;
    this.preparedChanged = false;
    this.setAttribute('aria-busy', String(this.preparedPending || this.loading));
    if (!wasMounting && this.preparedInvalid && !this.announcedPreparedInvalid) this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    this.announcedPreparedInvalid = this.preparedInvalid;
    this.isMounting = false;
    if (changed.has('height')) {
      syncChartHeight(this, this.height);
    }
    const inputLimit = this.inputLimitMessage();
    // The zoom hint is a standing affordance of the resting view, so zooming never re-announces it.
    const sampling = this.zoomSamplingHint() ? '' : this.dataTruncationMessage();
    const dataTruncation = inputLimit && sampling ? [inputLimit, sampling].join(this.localize('chartSummarySeparator')) : inputLimit || sampling;
    if (wasMounting) {
      this.lastDataTruncationAnnouncement = dataTruncation;
    } else if (dataTruncation !== this.lastDataTruncationAnnouncement) {
      this.lastDataTruncationAnnouncement = dataTruncation;
      if (dataTruncation) this.announcements.announcePolite(dataTruncation);
    }
    if (this.refocusMarkAfterUpdate) {
      this.refocusMarkAfterUpdate = false;
      this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${this.normalizedMarkIndex()}"]`)?.focus();
    }
    if (this.refocusChartAfterUpdate) {
      this.refocusChartAfterUpdate = false;
      this.svgEl?.focus();
    }
    const panTarget = this.zoomFocusTarget;
    if (panTarget) {
      this.zoomFocusTarget = undefined;
      const marks = this.navigationMarks();
      let position = -1;
      marks.forEach((mark, i) => {
        if (this.categoryInteraction || mark.datasetIndex === panTarget.datasetIndex) {
          const best = marks[position];
          if (!best || Math.abs(mark.index - panTarget.index) < Math.abs(best.index - panTarget.index)) position = i;
        }
      });
      if (position >= 0) this.focusMark(position);
    }
    if (this.refocusAfterZoomReset) {
      this.refocusAfterZoomReset = false;
      const mark = this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${this.normalizedMarkIndex()}"]`);
      if (mark) mark.focus();
      else this.svgEl?.focus();
    }
    // An arrow key changes only the active mark, so skip the per-tick text measurements.
    let fitLabels = changed.size === 0;
    for (const name of changed.keys()) {
      if (!nonGeometryKeys.has(name)) { fitLabels = true; break; }
    }
    if (fitLabels) {
      this.fitAxisTitles();
      this.fitCategoryLabels();
      this.fitPlotLabels();
    }
    if (this.svgEl) this.armResizeObserver();
    else this.resetResizeObserver();
    this.syncMeasuredLabelTargets();
    const dataChanged = syncKeys.some(name => changed.has(name));
    this.chartSync.update(this.syncGroup, !this.loading && !this.preparedInvalid && this.preparedModel?.kind !== 'series', dataChanged);
  }

  /** Fit using the rendered font after hydration, preserving Lit's text part anchors. */
  private fitAxisTitles(): void {
    if (!this.ownerDocument?.defaultView || !this.isConnected || !this.svgEl?.getClientRects().length) return;
    for (const title of this.svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"]')) {
      const text = Array.from(title.childNodes).find((node) => node.nodeType === 3) as Text | undefined;
      if (!text) continue;
      // Both axis titles render their full text as aria-label.
      const source = title.getAttribute('aria-label')!;
      const extent = finiteRange(Number(title.getAttribute('data-title-extent')), 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      const previous = this.axisTitleFits.get(title);
      if (
        previous?.source === source && previous.extent === extent &&
        previous.display === text.data && previous.width === title.getComputedTextLength()
      ) continue;
      title.style.removeProperty('opacity');
      text.data = source;
      if (title.getComputedTextLength() > extent) {
        text.data = '…';
        // Keep measurable geometry when no glyph fits so inherited font changes can restore it.
        if (title.getComputedTextLength() > extent) title.style.opacity = '0';
        else {
          // Binary search bounds layout reads logarithmically even for a very long caller title.
          let lower = 0;
          let upper = source.length;
          while (lower < upper) {
            const middle = Math.ceil((lower + upper) / 2);
            text.data = `${source.slice(0, middle)}…`;
            if (title.getComputedTextLength() <= extent) lower = middle;
            else upper = middle - 1;
          }
          // Do not leave the first half of a surrogate pair immediately before the ellipsis.
          const last = source.charCodeAt(lower - 1);
          if (last >= 0xd800 && last <= 0xdbff) lower -= 1;
          text.data = `${source.slice(0, lower)}…`;
        }
      }
      this.axisTitleFits.set(title, { source, extent, display: text.data, width: title.getComputedTextLength() });
    }
  }

  /** Truncate one category-axis tick to a real measured `extent`, the same binary-search shape
   *  fitAxisTitles() uses for axis titles: getComputedTextLength() measures what the browser
   *  actually painted, which a character-count estimate (APPROX_LABEL_CHARACTER_WIDTH, used only
   *  for the pre-layout initial paint) cannot. Only boundary ticks ('start' or 'end' anchors) reach
   *  here. Returns the far edge this tick actually occupies -- `x + width` toward the inline end,
   *  `x - width` toward the inline start -- so a caller resolving a neighboring tick can bound it
   *  against what this one really painted instead of its nominal budget. */
  private fitOneCategoryLabel(tick: SVGTextElement, x: number, anchor: string, extent: number): number {
    const width = this.fitCategoryBatch([{ tick, extent }])[0]!;
    const rtl = this.effectiveDirection === 'rtl';
    return anchor === (rtl ? 'end' : 'start') ? x + width : x - width;
  }

  /** Write a whole candidate round before measuring it, so one tick cannot flush another's write. */
  private fitCategoryBatch(
    items: { tick: SVGTextElement; extent: number }[], bandLabels = false,
  ): number[] {
    const candidates = items.map(({ tick, extent }) => {
      const text = Array.from(tick.childNodes).find(node => node.nodeType === 3) as Text | undefined;
      // Category ticks are queried by, and band labels always render, data-full-label.
      const source = tick.getAttribute('data-full-label')!;
      const bounded = finiteRange(extent, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      if (!bandLabels) tick.setAttribute('data-label-extent', String(bounded));
      if (text) text.data = source;
      return { tick, text, source, bounded, lower: 0, upper: source.length, middle: 0, overflow: false };
    });
    const fullWidths = candidates.map(item => item.tick.getComputedTextLength());
    candidates.forEach((item, index) => { item.overflow = !!item.text && fullWidths[index]! > item.bounded; });
    let searching = candidates.filter(item => item.overflow && item.source.length > 1);
    while (searching.length) {
      for (const item of searching) {
        item.middle = Math.ceil((item.lower + item.upper) / 2);
        item.text!.data = `${item.source.slice(0, item.middle)}…`;
      }
      const widths = searching.map(item => item.tick.getComputedTextLength());
      searching.forEach((item, index) => {
        if (widths[index]! <= item.bounded) item.lower = item.middle;
        else item.upper = item.middle - 1;
      });
      searching = searching.filter(item => item.lower < item.upper);
    }
    for (const item of candidates) {
      if (!item.text) continue;
      if (item.overflow) {
        const last = item.source.charCodeAt(item.lower - 1);
        if (last >= 0xd800 && last <= 0xdbff) item.lower--;
        const prefix = bandLabels
          ? categoryBandLabelPrefix(item.source, item.lower, this.effectiveLocale)
          : item.source.slice(0, item.lower);
        item.text.data = item.source.length ? `${prefix}…` : '';
      }
    }
    const widths = candidates.map(item => item.tick.getComputedTextLength());
    candidates.forEach((item, index) => {
      if (!item.text) return;
      // No glyph can be painted when even the ellipsis exceeds the available lane.
      const tooNarrow = item.overflow && widths[index]! > item.bounded;
      if (bandLabels) {
        // Keep hidden text measurable so a smaller font can restore the label.
        if (tooNarrow) item.tick.setAttribute('visibility', 'hidden');
        else item.tick.removeAttribute('visibility');
        return;
      }
      if (tooNarrow) {
        item.text.data = '';
        widths[index] = 0;
      }
      // Empty SVG text needs a nameable role to expose its full category name.
      if (item.text.data === '' && item.source.length > 0) item.tick.setAttribute('role', 'img');
      else item.tick.removeAttribute('role');
      if (item.text.data === item.source) item.tick.removeAttribute('aria-label');
      else item.tick.setAttribute('aria-label', item.source);
    });
    return widths;
  }

  /** Fit every category-axis tick to its real per-survivor slot width after layout.
   *  displayCategoryLabel()'s character-count estimate only sizes the pre-layout initial paint
   *  (renderChart()'s `categoryLabelWidth`, an AVERAGE decimation stride); real glyph widths vary
   *  by platform and font enough that the estimate alone can under-truncate (the painted text
   *  overflows its slot and collides with a neighbor) even where the average exactly matches the
   *  tightest real gap. A per-tick, per-neighbor re-fit is the only way to make "no overlap" an
   *  actual guarantee rather than a usually-true average:
   *
   *  A center-anchored (interior) survivor splits its own width in half each direction, so if its
   *  extent never exceeds the smaller of its two real neighbor gaps, two such neighbors can never
   *  together claim more than the gap between them. A boundary survivor ('start'/'end', pointed
   *  toward the plot interior -- see renderChart()) grows in one direction only and is fit FIRST,
   *  using the *entire* real gap to its one neighbor, so a long boundary label (this file's own
   *  test coverage requires one to render in full, unellipsized, whenever the plot is wide enough)
   *  is not pre-emptively starved by a neighbor that may not need the room. Its interior neighbor
   *  is then bounded by what the boundary tick ACTUALLY painted (this method's return value), not
   *  by the boundary's nominal budget -- the only order that can satisfy both "a long boundary
   *  label can use the whole gap" and "no realized overlap" at once. The rare case of exactly two
   *  boundary ticks and no interior arbiter between them splits their one shared gap evenly instead
   *  of letting both independently claim it in full. */
  private fitCategoryLabels(): void {
    if (!this.ownerDocument?.defaultView || !this.isConnected || !this.svgEl?.getClientRects().length) return;
    // A tick whose resolved text is empty paints nothing, so it arbitrates exactly like a tick
    // `axisLabelText` blanked with `null`: its labelled neighbors may grow into its slot.
    const ticks = [...this.svgEl.querySelectorAll<SVGTextElement>('[part="axis-label"][data-full-label]')]
      .filter((tick) => {
        const hasText = hasCategoryLabelText(tick.getAttribute('data-full-label'));
        if (!hasText) {
          tick.removeAttribute('role');
          tick.removeAttribute('aria-label');
        }
        return hasText;
      })
      .sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')));
    const count = ticks.length;
    if (count === 0) return;
    const MARGIN = BAR_CORNER_RADIUS;
    const positionOf = (tick: SVGTextElement): number => Number(tick.getAttribute('x')) || 0;
    // Every category tick renders an explicit text-anchor.
    const anchorOf = (tick: SVGTextElement): string => tick.getAttribute('text-anchor')!;

    const first = ticks[0]!;
    const last = ticks[count - 1]!;
    const firstIsBoundary = count > 1 && anchorOf(first) !== 'middle';
    const lastIsBoundary = count > 1 && anchorOf(last) !== 'middle';
    let firstRightEdge = positionOf(first);
    let lastLeftEdge = positionOf(last);

    if (firstIsBoundary && lastIsBoundary && count === 2) {
      const half = Math.max(0, (positionOf(last) - positionOf(first)) / 2 - MARGIN);
      firstRightEdge = this.fitOneCategoryLabel(first, positionOf(first), anchorOf(first), half);
      lastLeftEdge = this.fitOneCategoryLabel(last, positionOf(last), anchorOf(last), half);
    } else {
      if (firstIsBoundary) {
        const gap = positionOf(ticks[1]!) - positionOf(first);
        firstRightEdge = this.fitOneCategoryLabel(first, positionOf(first), anchorOf(first), gap - MARGIN);
      }
      if (lastIsBoundary) {
        const gap = positionOf(last) - positionOf(ticks[count - 2]!);
        lastLeftEdge = this.fitOneCategoryLabel(last, positionOf(last), anchorOf(last), gap - MARGIN);
      }
    }

    const svgWidth = this.svgEl.viewBox.baseVal.width || this.svgEl.getBoundingClientRect().width || MAX_SCROLL_CONTENT_WIDTH;
    const interiors: { tick: SVGTextElement; extent: number }[] = [];
    for (let index = 0; index < count; index++) {
      if ((index === 0 && firstIsBoundary) || (index === count - 1 && lastIsBoundary)) continue;
      const tick = ticks[index]!;
      const x = positionOf(tick);
      const leftAvailable = index === 0
        ? (x > 0 ? x : MAX_SCROLL_CONTENT_WIDTH)
        : index === 1 && firstIsBoundary
          ? x - firstRightEdge
          : (x - positionOf(ticks[index - 1]!)) / 2;
      const rightAvailable = index === count - 1
        ? (svgWidth > x ? svgWidth - x : MAX_SCROLL_CONTENT_WIDTH)
        : index === count - 2 && lastIsBoundary
          ? lastLeftEdge - x
          : (positionOf(ticks[index + 1]!) - x) / 2;
      const extent = 2 * Math.min(leftAvailable, rightAvailable) - MARGIN;
      interiors.push({ tick, extent });
    }
    this.fitCategoryBatch(interiors);
  }

  private fitPlotLabels(): void {
    if (!this.isConnected || !this.svgEl?.getClientRects().length) return;
    const labels = [...this.svgEl.querySelectorAll<SVGTextElement>('text[data-label-center]')].map(tick => {
      const left = Number(tick.getAttribute('data-label-left'));
      const right = Number(tick.getAttribute('data-label-right'));
      return { tick, left, right, extent: right - left };
    });
    const widths = this.fitCategoryBatch(labels, true);
    labels.forEach(({ tick, left, right }, index) => {
      const center = Number(tick.getAttribute('data-label-center'));
      tick.setAttribute('x', String(categoryBandLabelX(center, left, right, Math.min(widths[index]!, right - left))));
    });
  }

  private syncMeasuredLabelTargets(): void {
    if (!this.resizeObserver || !this.svgEl) return;
    const current = new Set(this.svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"], text[data-label-center]'));
    for (const title of this.measuredLabelTargets) {
      if (!current.has(title)) this.resizeObserver.unobserve(title);
    }
    for (const title of current) {
      if (!this.measuredLabelTargets.has(title)) this.resizeObserver.observe(title);
    }
    this.measuredLabelTargets = current;
  }

  private queueMeasuredLabelFit(): void {
    if (!this.resizeObserverDocument || this.measuredLabelFrame.pending) return;
    const generation = this.resizeObserverGeneration;
    // Font changes can alter text geometry without resizing the SVG. Fit on the next frame so
    // shortening observed text cannot feed back into the current ResizeObserver delivery.
    this.measuredLabelFrame.schedule(() => {
      if (this.resizeObserverGeneration !== generation) return;
      this.fitAxisTitles();
      this.fitPlotLabels();
    });
  }

  private colorFor(index: number, series: LyraLiteChartSeries): string {
    return sanitizeCssColor(series.color) ?? DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]!; // safe: modulo a non-empty constant palette
  }

  /** Effective closed-set type for both attribute and untyped property writes. */
  private get effectiveType(): LyraLiteChartType {
    return normalizeLiteChartType(this.type);
  }

  /**
   * Whether the per-series forced-colors encodings apply. Under `forced-colors: active` the
   * `--lr-color-chart-*` ramp behind `DEFAULT_PALETTE` is remapped onto the small repeating
   * system-color cycle the platform exposes, so series 1/4/7 (and 2/5/8, 3/6) paint identically.
   * Texture and line dash are what keep them apart — the SVG counterpart of the CanvasPattern and
   * `borderDash` cycle `<lr-chart>` applies to its own repeated colors.
   */
  private forcedColorsMemo?: boolean;

  private get polar(): boolean {
    return this.effectiveType === 'pie' || this.effectiveType === 'doughnut';
  }

  private polarScale?: { series: LyraLiteChartSeries; boundaries: number[] };

  private sliceBoundaries(series: LyraLiteChartSeries): number[] {
    if (this.polarScale?.series !== series) this.polarScale = { series, boundaries: polarBoundaries(series.data) };
    return this.polarScale.boundaries;
  }

  private sliceColor(index: number, series: LyraLiteChartSeries): string {
    return this.forcedColors() ? DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]!
      : sanitizeCssColor(series.colors?.[index]) ?? this.colorFor(index, series);
  }

  private forcedColors(): boolean {
    // Optional-chained: this is reached from render(), which @lit-labs/ssr runs server-side where
    // the element shim has no `ownerDocument` -- a bare property access throws there.
    // forcedColorsActive() already treats a nullish view as "not forced", which is the correct
    // server-render answer anyway.
    return this.forcedColorsMemo ??= forcedColorsActive(this.ownerDocument?.defaultView);
  }

  /** The legend swatch's texture key, or `nothing` on a normal palette. */
  private legendEncoding(index: number): ForcedColorEncodingName | typeof nothing {
    return this.forcedColors() ? forcedColorEncoding(index).name : nothing;
  }

  /** `stroke-dasharray` for a line series, or `nothing` on a normal palette. */
  private markDash(index: number): string | typeof nothing {
    if (!this.forcedColors()) {
      const id = this.preparedModel?.kind === 'series' && this.timeAxis ? this.preparedModel.series[index]?.id : undefined;
      const dash = id === undefined ? undefined : this.timeComparison?.series?.[id]?.dash;
      if (dash === true) return '6 4';
      return Array.isArray(dash) && dash.length > 0 && dash.length <= 16 && dash.every(value => Number.isFinite(value) && value >= 0) && dash.some(value => value > 0)
        ? dash.join(' ') : nothing;
    }
    const dash = forcedColorEncoding(index).dash;
    // The solid encoding has an empty dash list, which is not a valid `stroke-dasharray` value;
    // `none` is its explicit spelling and keeps that series' line unbroken.
    return dash.length ? dash.join(' ') : 'none';
  }

  /**
   * One `<pattern>` per series or slice, painted only while forced colors are active. Each tile lays the
   * series' own (system) color down first, then strokes the encoding's texture in the surface
   * color, mirroring `createForcedColorPattern()`'s canvas tiles shape for shape.
   */
  private renderForcedColorPatterns() {
    // Filled bars and sectors use a texture. Line series use a stroke dash.
    if (this.effectiveType === 'line' || !this.forcedColors()) return nothing;
    const polar = this.polar;
    const indexes = polar ? this.interactiveMarks().map(mark => mark.index) : this.recordSample().seriesIndexes;
    return svg`<defs>
      ${indexes.map(index => {
        const series = this.displayDatasets[polar ? 0 : index]!;
        return renderForcedColorPattern(
          `${this.forcedColorPatternId}-${index}`, index,
          polar ? this.sliceColor(index, series) : this.colorFor(index, series),
          'var(--lr-color-surface)',
        );
      })}
    </defs>`;
  }

  /** Dispatches to the host-provided `pointText` formatter when set, otherwise `undefined` (the
   *  caller falls back to its own built-in template) — mirrors `lr-heatmap`'s `resolveCellText()`. */
  private resolvePointText(
    label: string,
    value: number,
    datasetIndex: number,
    index: number,
  ): string | undefined {
    return callerFormatterText(this.formatter, {
      value,
      surface: 'visual',
      datasetIndex,
      index,
      label,
      seriesLabel: this.displayDatasets[datasetIndex]?.label,
      axis: 'y',
    }) ?? callerFormatterText(this.pointText, label, value, datasetIndex);
  }

  private formatTableCell(
    value: number,
    context: LyraLiteChartTableCellContext,
    numberFormat: Intl.NumberFormat,
  ): string {
    return callerFormatterText(this.formatter, {
      value,
      surface: 'table',
      datasetIndex: context.datasetIndex ?? undefined,
      index: context.index,
      label: context.label,
      seriesLabel: context.seriesLabel ?? undefined,
      axis: 'y',
      ...(context.kind === 'total' ? { statistic: 'total' as const } : {}),
    }) ?? callerFormatterText(this.tableCellFormatter, value, context) ??
      formatChartValue(value, this.effectiveLocale, numberFormat);
  }

  private tableTotalAt(index: number, seriesIndexes: readonly number[]): number | null {
    let total = 0;
    let hasValue = false;
    for (const seriesIndex of seriesIndexes) {
      // Sampled series indexes come from seriesVisibility() over these same displayDatasets.
      const series = this.displayDatasets[seriesIndex]!;
      const value = series.data[index];
      if (value == null || !Number.isFinite(value)) continue;
      total = finiteAdd(total, value);
      hasValue = true;
    }
    return hasValue ? total : null;
  }

  /** The complete category domain, including values supplied without a matching label. */
  private recordCount(): number {
    let count = this.displayLabels.length;
    for (const series of this.displayDatasets) {
      count = Math.max(count, series.data.length);
    }
    return count;
  }

  /** Source indexes shared by SVG marks and keyboard navigation. Fit layouts also thin it to the
   *  measured pixel width, since more marks than pixels cannot be told apart. */
  private recordSample() {
    return this.sampleRecords(this.layout === 'scroll' ? undefined : this.plotWidth || undefined, false);
  }

  /** Source indexes for the built-in data table and data list. Bounded only by `maxRecords`, never
   *  by the viewport width, so a narrow screen does not hide rows from assistive technology and a
   *  resize never changes the accessible row set. */
  private tableSample() {
    const marks = this.recordSample();
    const table = this.sampleRecords(undefined, true);
    // Equal sizes mean the width bound did not bite and both selections are identical; sharing the
    // mark sample keeps every memo keyed on its identity shared too.
    return table.rowIndexes.length === marks.rowIndexes.length && table.seriesIndexes.length === marks.seriesIndexes.length
      ? marks : table;
  }

  private sampleRecords(width: number | undefined, table: boolean) {
    // Marks, keyboard targets and the table all read this per render and per arrow key; the
    // inputs are immutable snapshots, so their identities decide whether it is current.
    const memo = table ? this.tableSampleMemo : this.recordSampleMemo;
    const limit = normalizeChartRecordLimit(this.maxRecords, MAX_LITE_CHART_RECORDS);
    const visibility = this.seriesVisibility();
    const polar = this.polar;
    const missingCategories = polar ? undefined : this.missingCategories;
    // A zoomed x window samples only its own categories; every index stays an original one.
    const zoom = this.zoomWindow();
    const windowStart = zoom?.start ?? 0;
    const windowEnd = zoom?.end ?? -1;
    if (memo?.labels === this.displayLabels && memo.missingCategories === missingCategories && memo.polar === polar && memo.visibility === visibility && memo.limit === limit && memo.width === width &&
      memo.windowStart === windowStart && memo.windowEnd === windowEnd) return memo.value;
    const rowCount = zoom ? zoom.end - zoom.start + 1 : this.recordCount();
    const seriesCount = visibility.indexes.length;
    const windowed = this.preparedActive
      ? { rowIndexes: Array.from({ length: rowCount }, (_, index) => index), seriesIndexes: visibility.indexes }
      : sampleChartTableIndexes(rowCount, seriesCount, {
          maxRecords: limit, ceiling: MAX_LITE_CHART_RECORDS, width, valueAt: (row, series) => visibility.visible[series]?.data[row + windowStart],
        });
    const sample = zoom ? { ...windowed, rowIndexes: windowed.rowIndexes.map(index => index + windowStart) } : windowed;
    const rowIndexes = polar && seriesCount === 1 && this.displayDatasets.length === 1 && sample.rowIndexes.length < rowCount
      ? polarSampleRows(sample.rowIndexes, this.sliceBoundaries(this.displayDatasets[0]!)) : sample.rowIndexes;
    const seriesIndexes = this.preparedActive || !visibility.hidden.size ? sample.seriesIndexes
      : sample.seriesIndexes.map(index => visibility.indexes[index]!);
    // Keep the full-series legend reachable even when the visual sample contains no marks.
    const legendIndexes = !visibility.hidden.size ? seriesIndexes : this.preparedActive
      ? this.displayDatasets.map((_, index) => index)
      : sampleChartTableIndexes(rowCount, this.displayDatasets.length, { maxRecords: limit, ceiling: MAX_LITE_CHART_RECORDS, width }).seriesIndexes;
    const missing = this.preparedEffective?.missing ?? resolveMissingCategories(
      missingCategories ?? [], this.displayLabels, sample.rowIndexes,
      index => !this.displayDatasets.some(series => Number.isFinite(series.data[index])),
    );
    const value = { rowCount, seriesCount, rowIndexes, seriesIndexes, legendIndexes, missing };
    const next = { labels: this.displayLabels, visibility, limit, width, missingCategories, polar, windowStart, windowEnd, value };
    if (table) this.tableSampleMemo = next;
    else this.recordSampleMemo = next;
    return value;
  }

  private tableSampleMemo?: LyraLiteChart['recordSampleMemo'];

  private recordSampleMemo?: {
    limit: number;
    width: number | undefined;
    labels: readonly string[];
    visibility: ReturnType<LyraLiteChart['seriesVisibility']>;
    polar: boolean;
    missingCategories: readonly (number | string)[] | undefined;
    windowStart: number;
    windowEnd: number;
    value: { missing: ReadonlySet<number>; rowCount: number; seriesCount: number; legendIndexes: readonly number[] } & ReturnType<typeof sampleChartTableIndexes>;
  };

  private marksMemo?: {
    sample: object;
    type: LyraLiteChartType;
    skipZero: boolean;
    comparison: LyraLiteChartTimeComparison | undefined;
    timeAxis: LyraChartTimeUnit | undefined;
    prepared: object | undefined;
    value: InteractiveMark[];
    /** `value` followed by the band-bound marks that stay out of keyboard navigation. */
    listed: InteractiveMark[];
    indexes?: Map<string, number>;
    categories?: InteractiveMark[];
    categoryIndexes?: Map<number, number>;
  };

  private generatedDataIsSampled(sample = this.tableSample()): boolean {
    if (sample.rowCount === 0 || sample.seriesCount === 0) return false;
    return sample.rowIndexes.length < sample.rowCount || sample.seriesIndexes.length < sample.seriesCount;
  }

  private inputLimitMessage(): string {
    if (this.preparedActive) return '';
    if (!this.datasetsTruncated && !this.labelsTruncated) return '';
    // Say which end of the input was dropped: the trailing entries, or the oldest under follow-latest.
    const newest = this.inputAdmission.endsWith(':newest');
    if (this.overridesSharedInputLimit(newest ? 'liteChartInputLimitLast' : 'liteChartInputLimitFirst')) {
      return this.localize('chartInputLimit');
    }
    return newest ? this.localize('liteChartInputLimitLast') : this.localize('liteChartInputLimitFirst');
  }

  /** Whether the host overrode the shared `chartInputLimit` key, through `strings` or the catalog it
   *  registered for this locale, without also overriding the end-specific `key`; that text then
   *  keeps showing for either end. */
  private overridesSharedInputLimit(key: string): boolean {
    const has = (catalog: object, name: string) => Object.prototype.hasOwnProperty.call(catalog, name);
    if (has(this.strings, key)) return false;
    if (has(this.strings, 'chartInputLimit')) return true;
    // The nearest catalog that names either key decides, as message lookup would: 'fr-FR', then 'fr', then 'en'.
    const locale = this.renderMessageLocale;
    for (let tag = locale; tag; tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-')))) {
      const registered = getRegisteredLyraLocaleKeys(tag);
      if (registered.includes(key)) return false;
      if (registered.includes('chartInputLimit')) return true;
    }
    const english = getRegisteredLyraLocaleKeys('en');
    return english.includes('chartInputLimit') && !english.includes(key);
  }

  /** Whether the sampling notice is the zoom hint: the chart can zoom (`zoomable` or
   *  `with-overview`) and its generated table samples the shown window. */
  private zoomSamplingHint(): boolean {
    return (this.zoomable || this.withOverview) && this.zoomSupported && !this.hasCustomDataTable() &&
      this.generatedDataIsSampled();
  }

  private dataTruncationMessage(): string {
    // A chart that can zoom samples its resting window by design; zooming in reaches every point.
    if (this.zoomSamplingHint()) return this.localize('liteChartZoomSampled');
    // The generated table is sampled only by maxRecords. A plot thinned to its pixel width alone
    // still has a complete table, which the plot-only notice says.
    if (this.generatedDataIsSampled()) {
      return this.localize(this.hasCustomDataTable() ? 'chartPlotSampled' : 'chartDataSampled');
    }
    return this.generatedDataIsSampled(this.recordSample()) ? this.localize('chartPlotSampled') : '';
  }

  private hasCustomDataTable(): boolean {
    // Keep the server's fallback through the first hydration render. The browser
    // seed in willUpdate queues the correction once slot assignments are available.
    return !this.renderSlotPresence(false) && hasSlottedChartDataTable(this);
  }

  /** The ordered set of eligible marks used by both keyboard navigation and
   * the screen-reader data alternative. */
  private interactiveMarks(): InteractiveMark[] {
    const sample = this.recordSample();
    const memo = this.marksMemo;
    if (memo?.sample === sample && memo.type === this.effectiveType && memo.skipZero === this.skipZero &&
      memo.comparison === this.timeComparison && memo.timeAxis === this.timeAxis && memo.prepared === this.preparedModel)
      return memo.value;
    const { marks, listed } = this.buildMarks(sample);
    this.marksMemo = { sample, type: this.effectiveType, skipZero: this.skipZero, comparison: this.timeComparison,
      timeAxis: this.timeAxis, prepared: this.preparedModel, value: marks, listed };
    return marks;
  }

  private buildMarks(sample: ReturnType<LyraLiteChart['recordSample']>): { marks: InteractiveMark[]; listed: InteractiveMark[] } {
    const marks: InteractiveMark[] = [];
    const bound: InteractiveMark[] = [];
    if (this.polar) {
      const series = this.displayDatasets[0];
      if (series && this.displayDatasets.length === 1 && sample.seriesIndexes.length) {
        for (const index of sample.rowIndexes) {
          const value = series.data[index];
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
            marks.push({ datasetIndex: 0, index, label: this.datumLabel(0, index), value });
          }
        }
      }
    } else if (this.effectiveType === 'bar') {
      for (const index of sample.rowIndexes) {
        if (sample.missing.has(index)) {
          marks.push({ datasetIndex: -1, index, label: this.displayLabels[index] ?? '', value: null });
          continue;
        }
        for (const datasetIndex of sample.seriesIndexes) {
          const value = this.displayDatasets[datasetIndex]?.data[index];
          if (value == null || !Number.isFinite(value) || (this.skipZero && value === 0)) continue;
          marks.push({ datasetIndex, index, label: this.datumLabel(datasetIndex, index), value });
        }
      }
    } else {
      for (const datasetIndex of sample.seriesIndexes.length ? sample.seriesIndexes : [-1]) {
        const series = this.displayDatasets[datasetIndex];
        // A band bound keeps its values in the data list but takes no keyboard stop.
        const target = this.boundOnly(datasetIndex) ? bound : marks;
        sample.rowIndexes.forEach((index) => {
          if (sample.missing.has(index) && (datasetIndex === sample.seriesIndexes[0] || !series)) {
            marks.push({ datasetIndex: -1, index, label: this.displayLabels[index] ?? '', value: null });
            return;
          }
          const value = series?.data[index];
          if (value == null || !Number.isFinite(value)) return;
          target.push({ datasetIndex, index, label: this.datumLabel(datasetIndex, index), value });
        });
      }
    }
    return { marks, listed: bound.length ? [...marks, ...bound] : marks };
  }

  /** Every mark the accessible data list reads: keyboard marks, then band-bound observations.
   *  It reads the table sample, so a narrow plot never removes entries from the list. */
  private listedMarks(): InteractiveMark[] {
    const sample = this.tableSample();
    if (sample === this.recordSample()) {
      this.interactiveMarks();
      return this.marksMemo!.listed;
    }
    const memo = this.listedMarksMemo;
    if (memo?.sample === sample && memo.type === this.effectiveType && memo.skipZero === this.skipZero &&
      memo.comparison === this.timeComparison && memo.timeAxis === this.timeAxis && memo.prepared === this.preparedModel)
      return memo.value;
    const { listed } = this.buildMarks(sample);
    this.listedMarksMemo = { sample, type: this.effectiveType, skipZero: this.skipZero, comparison: this.timeComparison,
      timeAxis: this.timeAxis, prepared: this.preparedModel, value: listed };
    return listed;
  }

  private listedMarksMemo?: Omit<NonNullable<LyraLiteChart['marksMemo']>, 'listed'>;

  /** A prepared series whose `timeComparison` entry sets `boundOnly`: it bounds bands without its
   *  own stroke, points, legend entry, readout row or keyboard stop. */
  private boundOnly(datasetIndex: number): boolean {
    const prepared = this.preparedModel;
    if (this.effectiveType !== 'line' || !this.timeComparison || !this.timeAxis || prepared?.kind !== 'series') return false;
    const id = prepared.series[datasetIndex]?.id;
    return id !== undefined && this.timeComparison.series?.[id]?.boundOnly === true;
  }

  /** A fit-layout chart needs the SVG's allocated dimensions before any coordinate-based
   * content can be drawn. Keep the SVG itself mounted so ResizeObserver can provide that first
   * measurement, while a realm without ResizeObserver keeps the established fallback rendering. */
  private awaitingFitMeasurement(): boolean {
    return (
      this.layout === 'fit' &&
      this.fitMeasurementAvailable &&
      !this.keepHydratedFitGeometry &&
      (this.plotWidth <= 0 || this.plotHeight <= 0)
    );
  }

  private refreshFitMeasurementAvailability(): void {
    this.fitMeasurementAvailable = typeof this.ownerDocument?.defaultView?.ResizeObserver === 'function';
  }

  private markIndexMap(): Map<string, number> {
    const marks = this.interactiveMarks();
    const memo = this.marksMemo!;
    memo.indexes ??= new Map(marks.map((mark, index) => [`${mark.datasetIndex}:${mark.index}`, index]));
    return memo.indexes;
  }

  private navigationMarks(): InteractiveMark[] {
    const marks = this.interactiveMarks();
    if (!this.categoryInteraction) return marks;
    // Bar marks are already in source-category order. Keep the first visible mark of each
    // category, including explicit missing-category placeholders used for navigation only.
    return this.marksMemo!.categories ??= marks.filter((mark, i) => mark.index !== marks[i - 1]?.index);
  }

  private categoryMarkIndexes(): Map<number, number> {
    const marks = this.navigationMarks();
    return this.marksMemo!.categoryIndexes ??= new Map(marks.map((mark, i) => [mark.index, i]));
  }

  private normalizedMarkIndex(marks = this.navigationMarks()): number {
    return marks.length ? Math.min(Math.max(this.activeMarkIndex, 0), marks.length - 1) : -1;
  }

  /** The message key and interpolation values of one mark's summary, shared by the spoken
   *  announcement (a plain string) and the visible data-list item (with isolated values). */
  private markSummary(
    index: number,
    marks: readonly InteractiveMark[],
  ): IsolatableMessage | undefined {
    const mark = marks[index];
    if (!mark) return undefined;
    if (mark.value === null) return {
      format: values => this.localize('liteChartCustomMarkSummary', undefined, values),
      values: { content: this.categoryGapText(mark.index),
        index: getNumberFormat(this.effectiveLocale).format(index + 1),
        total: getNumberFormat(this.effectiveLocale).format(marks.length) },
      isolated: ['content'],
    };
    const series = normalizeLabel(this.displayDatasets[mark.datasetIndex]?.label) ?? this.localize('chartSeriesLabel');
    const custom = callerFormatterText(this.formatter, {
      value: mark.value,
      surface: 'spoken',
      datasetIndex: mark.datasetIndex,
      index: mark.index,
      label: mark.label,
      seriesLabel: series,
      axis: 'y',
    }) ?? this.resolvePointText(mark.label, mark.value, mark.datasetIndex, mark.index);
    if (custom) {
      return {
        format: (values) => this.localize('liteChartCustomMarkSummary', undefined, values),
        values: {
          content: custom,
          index: getNumberFormat(this.effectiveLocale).format(index + 1),
          total: getNumberFormat(this.effectiveLocale).format(marks.length),
        },
        isolated: ['content'],
      };
    }
    return {
      format: (values) => this.localize('liteChartMarkSummary', undefined, values),
      values: {
        series,
        label: mark.label,
        value: formatChartValue(mark.value, this.effectiveLocale),
        index: getNumberFormat(this.effectiveLocale).format(index + 1),
        total: getNumberFormat(this.effectiveLocale).format(marks.length),
      },
      isolated: ['series', 'label', 'value'],
    };
  }

  private dataTableRows?: TemplateResult[];
  private deferredTableRows?: TemplateResult[];
  private cancelDeferredTable?: () => void;
  private deferredTableGeneration = 0;
  private streamingTableUpdate = false;

  private clearDeferredTable(): void {
    this.deferredTableGeneration++;
    this.cancelDeferredTable?.();
    this.cancelDeferredTable = undefined;
    this.deferredTableRows = undefined;
  }

  private deferStreamedTable(): void {
    if (this.dataTableVisible || this.displayDatasets.length < 2 || this.hasCustomDataTable()) {
      this.clearDeferredTable();
      return;
    }
    const view = this.ownerDocument?.defaultView;
    if (!this.isConnected || !view || this.cancelDeferredTable || !this.dataTableRows) return;
    const generation = ++this.deferredTableGeneration;
    this.deferredTableRows = this.dataTableRows;
    const refresh = (): void => {
      if (generation !== this.deferredTableGeneration || !this.isConnected || this.ownerDocument.defaultView !== view) return;
      this.deferredTableGeneration++;
      this.cancelDeferredTable = undefined;
      this.deferredTableRows = undefined;
      this.dataTableRows = undefined;
      super.requestUpdate();
    };
    if (view.requestIdleCallback && view.cancelIdleCallback) {
      const handle = view.requestIdleCallback(refresh, { timeout: 250 });
      this.cancelDeferredTable = () => view.cancelIdleCallback(handle);
    } else {
      const handle = view.setTimeout(refresh, 0);
      this.cancelDeferredTable = () => view.clearTimeout(handle);
    }
  }

  private activationGeneration = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined || preparedDataKeys.has(args[0])) {
      this.preparedDirty = true;
      this.preparedRequests?.refresh();
    }
    if (args[0] === 'missingCategories') this.preparedEffective = undefined;
    this.forcedColorsMemo = undefined;
    // Moving the active mark does not change table contents. Explicit refreshes still
    // rebuild rows when a formatter captures state outside its arguments.
    if (args[0] === undefined || liteTableKeys.has(args[0])) {
      this.dataTableRows = undefined;
      this.dataListMemo = undefined;
      if (!this.streamingTableUpdate || this.dataTableVisible) this.clearDeferredTable();
    }
    if (args[0] === undefined || liteActivationKeys.has(args[0])) this.activationGeneration++;
    super.requestUpdate(...args);
  }

  private renderDataTableRows(): TemplateResult[] {
    if (!this.dataTableVisible && this.deferredTableRows) return this.deferredTableRows;
    if (this.dataTableRows) return this.dataTableRows;
    const recordSample = this.tableSample();
    const direction: ChartTextDirection = this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr';
    const tableNumberFormat = getNumberFormat(this.effectiveLocale);
    const showTableTotals = this.effectiveType === 'bar' && this.stacked && this.tableTotals;
    return this.dataTableRows = recordSample.rowIndexes.map(
      (index) => {
        const label = normalizeLabel(this.displayLabels[index]) ?? '';
        if (recordSample.missing.has(index)) {
          const columns = recordSample.seriesIndexes.length + Number(showTableTotals);
          return html`<tr><th scope="row">${isolateHtml(columns
            ? label || tableNumberFormat.format(index + 1) : this.categoryGapText(index), direction)}</th>
            ${columns ? html`<td colspan=${columns}>${this.localize('noData')}</td>` : nothing}</tr>`;
        }
        return html`<tr>
        <th scope="row">${isolateHtml(
          label || tableNumberFormat.format(index + 1),
          direction,
        )}</th>
        ${recordSample.seriesIndexes.map((datasetIndex) => {
          const series = this.displayDatasets[datasetIndex]!;
          const value = series.data[index];
          return html`<td>${isolateHtml(value == null || !Number.isFinite(value)
            ? (value === null && this.displaysGaps(series) ? this.localize('noData') : '')
            : this.formatTableCell(
                value,
                {
                  kind: 'value',
                  datasetIndex,
                  index,
                  label,
                  seriesLabel: series.label,
                },
                tableNumberFormat,
              ), direction)}</td>`;
        })}
        ${showTableTotals
          ? (() => {
              const total = this.tableTotalAt(index, recordSample.seriesIndexes);
              return html`<td>${isolateHtml(total == null
                ? ''
                : this.formatTableCell(
                    total,
                    {
                      kind: 'total',
                      datasetIndex: null,
                      index,
                      label,
                      seriesLabel: null,
                    },
                    tableNumberFormat,
                  ), direction)}</td>`;
            })()
          : nothing}
      </tr>`;
      },
    );
  }

  private dataListMemo?: { marks: readonly InteractiveMark[]; visible: boolean; value: TemplateResult[] };

  /** The data-list items, rebuilt only when the marks or visibility change, not per arrow key. */
  private dataListItems(marks: readonly InteractiveMark[]): TemplateResult[] {
    const visible = this.dataTableVisible;
    const memo = this.dataListMemo;
    if (memo?.marks === marks && memo.visible === visible) return memo.value;
    const value = marks.map((_mark, index) => html`<li>${visible
      ? this.markListItem(index, marks)
      : this.markAnnouncement(index, marks)}</li>`);
    if (this.preparedModel?.kind === 'series' && this.nullStyle === 'gap-mark') {
      const sample = this.tableSample();
      for (const datasetIndex of sample.seriesIndexes) {
        const series = this.preparedModel.series[datasetIndex];
        for (const index of sample.rowIndexes) {
          if (series?.samples[index]?.y === null) value.push(html`<li>${this.gapLabel(datasetIndex, index)}</li>`);
        }
      }
    }
    this.dataListMemo = { marks, visible, value };
    return value;
  }

  private markAnnouncement(index: number, marks: readonly InteractiveMark[] = this.interactiveMarks()): string {
    const summary = this.markSummary(index, marks);
    return summary ? summary.format(summary.values) : '';
  }

  /** The visible data-list item: the same sentence as the announcement, with the caller-supplied
   *  and formatted values each isolated so a number-first value keeps its order under RTL. Only
   *  the visible list needs the isolated parts; a visually hidden one keeps the plain string, since
   *  isolation changes painted order and nothing a screen reader reads. */
  private markListItem(index: number, marks: readonly InteractiveMark[]) {
    const summary = this.markSummary(index, marks);
    if (!summary) return '';
    return isolatedMessage(summary.format, summary.values, summary.isolated);
  }

  private onMarkFocus(index: number): void {
    const marks = this.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    this.publishSyncMark(marks[index]!);
    if (this.comparisonBounds) this.showTimeReading(this.preparedModel?.series[marks[index]!.datasetIndex]?.samples[marks[index]!.index]?.x);
    // `force: true` bypasses `<lr-live-region>`'s default throttle window --
    // each roving-tabindex move is its own discrete, user-driven navigation
    // event (not a streaming firehose), so it must land immediately rather
    // than waiting out (or getting coalesced by) the throttle.
    const mark = marks[index]!;
    const announcement = this.categoryInteraction && mark.value !== null
      ? this.renderRoot.querySelector(`[data-mark-index="${index}"]`)?.getAttribute('aria-label')
      : this.withBandContext(this.markAnnouncement(index, marks), mark.index);
    if (announcement) this.liveRegion?.announce(announcement, { force: true });
  }

  private focusMark(index: number): void {
    const marks = this.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    void this.updateComplete.then(() => {
      const mark = this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${index}"]`);
      if (!mark) return;
      if (shadowFocusTarget(this) === mark) this.onMarkFocus(index);
      else mark.focus();
    });
  }

  /**
   * A value-to-y-pixel mapping for a bar's top/bottom edge. `'linear'` (the
   * default) is the standard `niceDomain`-fraction formula. `'sqrt'`
   * compresses each signed magnitude independently around the linear zero
   * baseline, so positive and negative bars stay on their respective sides.
   *
   * NOT used for the `stacked && scale === 'sqrt'` case — that combination's
   * proportionality (compress the bar's *total* height once, then split it
   * linearly by each segment's share) is computed directly in `renderBars()`,
   * since a per-segment call here (compressing each segment's absolute
   * cumulative stack position independently) is exactly the non-proportional
   * bug this method's stacked callers used to have.
   */
  private barValueToY(value: number, plotY: number, plotH: number, lo: number, hi: number): number {
    if (this.scale === 'sqrt') {
      const zeroY = plotY + plotH - domainFraction(0, lo, hi) * plotH;
      if (value >= 0) {
        const domainMax = hi > 0 ? hi : 1;
        const fraction = Math.sqrt(
          Math.min(domainMax, value) / domainMax
        );
        return zeroY - fraction * (zeroY - plotY);
      }
      const domainMax = lo < 0 ? -lo : 1;
      const fraction = Math.sqrt(
        Math.min(domainMax, -value) / domainMax
      );
      return zeroY + fraction * (plotY + plotH - zeroY);
    }
    return plotY + plotH - this.valueFraction(value, lo, hi) * plotH;
  }

  /**
   * The `[0, 1]` axis fraction for `value` under the active `scale`.
   *
   * `'logarithmic'` routes through `logDomainFraction`; everything else keeps the plain linear
   * `domainFraction`. Deliberately does NOT fold in `'sqrt'`: that mode compresses bars only, and
   * has never moved gridlines or line points, so pulling it in here would silently change existing
   * output. Bars reach this through `barValueToY()`, which applies sqrt before calling in.
   */
  private valueFraction(value: number, lo: number, hi: number): number {
    return this.scale === 'logarithmic'
      ? logDomainFraction(value, this.logDomainFloor(lo, hi), hi)
      : domainFraction(value, lo, hi);
  }

  /**
   * The lower bound of a logarithmic axis.
   *
   * Deliberately NOT the linear `lo`: the zero baseline is on by default, so `lo` is normally
   * `0`, and zero has no logarithm. Deriving it from the smallest POSITIVE datum instead is what
   * makes the axis span the data's real decades — otherwise a 1..1000 series collapses onto a
   * single decade and every value below the top one pins to the baseline. The floor is the power
   * of ten strictly below that datum, so the smallest value still has a visible height (a count of
   * 1 never looks like an empty bin) and the bottom tick is a round decade. Falls back to a decade
   * below the maximum when no positive datum exists, which keeps the geometry finite for a
   * degenerate series.
   */
  private logDomainFloor(lo: number, hi: number): number {
    if (lo > 0) return lo;
    // Every plotted coordinate asks for the floor; scan the immutable snapshot once per data set.
    const datasets = this.seriesVisibility().visible;
    const annotations = this.resolvedAnnotations();
    const zoom = this.preparedModel?.kind === 'series' ? null : this.zoomWindow();
    const start = zoom?.start ?? 0;
    const end = zoom?.end ?? -1;
    if (
      this.smallestPositive?.datasets !== datasets ||
      this.smallestPositive.annotations !== annotations ||
      this.smallestPositive.start !== start ||
      this.smallestPositive.end !== end
    ) {
      let smallest = Number.POSITIVE_INFINITY;
      for (const series of datasets) {
        const last = zoom ? Math.min(zoom.end, series.data.length - 1) : series.data.length - 1;
        for (let i = start; i <= last; i++) {
          const value = series.data[i];
          if (value == null || !Number.isFinite(value) || value <= 0) continue;
          if (value < smallest) smallest = value;
        }
      }
      for (const annotation of annotations) {
        if (annotation.axis === 'x') continue;
        for (const value of [annotation.value ?? annotation.from, annotation.value ?? annotation.to]) {
          if (value !== undefined && value > 0) smallest = Math.min(smallest, value);
        }
      }
      this.smallestPositive = { datasets, annotations, start, end, value: smallest };
    }
    const smallest = this.smallestPositive.value;
    if (Number.isFinite(smallest)) return decadeBelow(smallest);
    return hi > 0 ? hi / 10 : 1;
  }

  private smallestPositive?: {
    datasets: readonly LyraLiteChartSeries[];
    annotations: readonly LyraChartAnnotation[];
    start: number;
    end: number;
    value: number;
  };

  /** Normalizes `minBarHeight` to a non-negative pixel floor, or `undefined` when left unset -- a
   *  non-finite/negative explicit value falls back to `0` (a no-op floor, since a bar's natural
   *  height is never negative) rather than corrupting every stacked-bar Y position it's compared
   *  against/subtracted from in `renderBars()`. A practical ceiling keeps its derived SVG geometry
   *  bounded even when an otherwise finite public property is enormous. */
  private effectiveMinBarHeight(): number | undefined {
    return this.minBarHeight == null
      ? undefined
      : finiteRange(this.minBarHeight, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
  }

  /**
   * A rounded-top-corners `<path>` `d` string for a bar occupying
   * `[x, y, x+w, y+h]` — an SVG `<rect>` can only express a uniform radius
   * on all four corners, so `roundedBars` switches the mark to a path
   * instead of adding `rx`/`ry` to keep the bottom edge square against the
   * baseline. `r` is clamped so it never exceeds half the bar's width or its
   * full height (a thin/short bar degrades to a plain rectangle path rather
   * than self-intersecting).
   */
  private roundedBarPath(x: number, y: number, w: number, h: number): string {
    const r = Math.max(0, Math.min(BAR_CORNER_RADIUS, w / 2, h));
    if (r <= 0) return `M${x},${y} h${w} v${h} h${-w} Z`;
    return `M${x},${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} H${x} Z`;
  }

  private domainMemo?: {
    visible: readonly LyraLiteChartSeries[];
    preparedModel: PreparedChartModel | undefined;
    type: LyraLiteChartType;
    stacked: boolean;
    withoutZeroBaseline: boolean;
    scale: LyraLiteChartScale;
    annotations: readonly LyraChartAnnotation[];
    zoomStart: number;
    zoomEnd: number;
    value: { lo: number; hi: number; ticks: number[] };
  };

  private domain() {
    const visibility = this.seriesVisibility();
    const preparedModel = this.preparedModel;
    const type = this.effectiveType;
    const stacked = this.stacked;
    const withoutZeroBaseline = this.withoutZeroBaseline;
    const scale = this.scale;
    const annotations = this.resolvedAnnotations();
    const zoom = preparedModel?.kind === 'series' ? null : this.zoomWindow();
    const zoomStart = zoom?.start ?? 0;
    const zoomEnd = zoom ? zoom.end : this.recordCount() - 1;
    const memo = this.domainMemo;
    if (
      memo &&
      memo.visible === visibility.visible &&
      memo.preparedModel === preparedModel &&
      memo.type === type &&
      memo.stacked === stacked &&
      memo.withoutZeroBaseline === withoutZeroBaseline &&
      memo.scale === scale &&
      memo.annotations === annotations &&
      memo.zoomStart === zoomStart &&
      memo.zoomEnd === zoomEnd
    ) {
      return memo.value;
    }
    let lo = Infinity;
    let hi = -Infinity;
    if (preparedModel?.kind === 'series') {
      for (const index of visibility.indexes) {
        const domain = preparedModel.series[index]?.yDomain;
        if (domain) { lo = Math.min(lo, domain.min); hi = Math.max(hi, domain.max); }
      }
    } else if (type === 'bar' && stacked) {
      // Stacked bars: each category's extent is the sum of its (signed)
      // positive/negative segments, not the max single value.
      const count = zoomEnd + 1;
      for (let i = zoomStart; i < count; i++) {
        let pos = 0;
        let neg = 0;
        for (const s of visibility.visible) {
          const v = s.data[i];
          if (v == null || !Number.isFinite(v)) continue;
          if (v >= 0) pos = finiteAdd(pos, v);
          else neg = finiteAdd(neg, v);
        }
        lo = Math.min(lo, neg);
        hi = Math.max(hi, pos);
      }
    } else {
      for (const s of visibility.visible) {
        const end = Math.min(zoomEnd, s.data.length - 1);
        for (let i = zoomStart; i <= end; i++) {
          const v = s.data[i];
          if (v == null || !Number.isFinite(v)) continue;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    for (const annotation of annotations) {
      if (annotation.axis === 'x') continue;
      for (const value of [annotation.value ?? annotation.from, annotation.value ?? annotation.to]) {
        if (value === undefined || (scale === 'logarithmic' && value <= 0)) continue;
        lo = Math.min(lo, value);
        hi = Math.max(hi, value);
      }
    }
    const domain = niceDomain(lo, hi, !withoutZeroBaseline, TICK_COUNT);
    let value = domain;
    if (scale === 'logarithmic') {
      const ticks = logarithmicTicks(this.logDomainFloor(domain.lo, domain.hi), domain.hi, TICK_COUNT);
      if (ticks) value = { ...domain, ticks };
    }
    this.domainMemo = {
      visible: visibility.visible,
      preparedModel,
      type,
      stacked,
      withoutZeroBaseline,
      scale,
      annotations,
      zoomStart,
      zoomEnd,
      value,
    };
    return value;
  }

  private emitCategory({ index, label }: InteractiveMark): void {
    if (this.isConnected) this.emit('lr-category-activate', { index, label });
  }

  private emitPoint(datasetIndex: number, index: number): void {
    if (!this.isConnected) return;
    const generation = this.activationGeneration;
    const model = this.preparedModel;
    if (model && !emitPreparedSourceSelection((name, detail) => this.emit(name, detail), model, datasetIndex, index)) return;
    // A source-select listener may replace the data or remove the chart; stop once the mark is stale.
    if (!this.isConnected || generation !== this.activationGeneration) return;
    const label = this.datumLabel(datasetIndex, index);
    const value = this.displayDatasets[datasetIndex]?.data[index] ?? null;
    this.emit('lr-datum-activate', {
      kind: this.polar ? 'slice' : this.effectiveType === 'bar' ? 'bar' : 'point',
      datasetIndex,
      index,
      label,
      value,
    });
    if (!this.isConnected || generation !== this.activationGeneration) return;
    this.emit('lr-point-activate', { datasetIndex, index, label, value });
  }

  private emitNearestLinePoint(
    event: MouseEvent,
    points: readonly LineHitPoint[],
    fallbackDatasetIndex: number,
    fallbackIndex: number,
  ): void {
    let selected = points.find(
      (point) => point.datasetIndex === fallbackDatasetIndex && point.index === fallbackIndex,
    );
    const currentTarget = event.currentTarget;
    const svgElement =
      isSvgElement(currentTarget) ? currentTarget.ownerSVGElement : null;
    const screenMatrix = svgElement?.getScreenCTM();

    // A physical pointer click carries screen coordinates and `detail > 0`; choose the closest
    // mark in both axes so overlapping 24px targets cannot hand selection to whichever series was
    // painted last. Programmatic `.click()`/dispatchEvent() activation has `detail === 0`, so it
    // intentionally keeps the addressed mark as its deterministic fallback.
    if (event.detail > 0 && svgElement && screenMatrix && points.length) {
      const renderedPoint = svgElement.createSVGPoint();
      const squaredDistance = (point: LineHitPoint): number => {
        renderedPoint.x = point.x;
        renderedPoint.y = point.y;
        const screenPoint = renderedPoint.matrixTransform(screenMatrix);
        const dx = event.clientX - screenPoint.x;
        const dy = event.clientY - screenPoint.y;
        return dx * dx + dy * dy;
      };
      let bestDistance = selected
        ? squaredDistance(selected)
        : Number.POSITIVE_INFINITY;
      for (const point of points) {
        const distance = squaredDistance(point);
        if (distance < bestDistance) {
          selected = point;
          bestDistance = distance;
        }
      }
    }

    this.emitPoint(
      selected?.datasetIndex ?? fallbackDatasetIndex,
      selected?.index ?? fallbackIndex,
    );
  }

  private displaysGaps(series: LyraLiteChartSeries): boolean {
    return (series.nullStyle ?? this.nullStyle) === 'gap-mark';
  }

  private gapLabel(datasetIndex: number, index: number): string {
    return this.localize('liteChartBarLabel', undefined, {
      series: normalizeLabel(this.displayDatasets[datasetIndex]?.label) ?? this.localize('chartSeriesLabel'),
      label: this.datumLabel(datasetIndex, index),
      value: this.localize('noData'),
    });
  }

  private categoryGapText(index: number): string {
    const label = normalizeLabel(this.displayLabels[index]) ?? getNumberFormat(this.effectiveLocale).format(index + 1);
    return [label, this.localize('noData')].join(this.localize('chartSummarySeparator'));
  }

  private bandContext(index: number): string[] {
    return this.bandRanges.filter(range => range.start <= index && index <= range.end)
      .map(range => categoryBandName(range.band));
  }

  private withBandContext(text: string, index: number): string {
    return this.bandRanges.length ? [text, ...this.bandContext(index)].join(this.localize('chartSummarySeparator')) : text;
  }

  private renderGap(datasetIndex: number, index: number, x: number, y: number, width: number, height: number) {
    const text = this.withBandContext(this.gapLabel(datasetIndex, index), index);
    return svg`<rect part="gap-mark" x=${x} y=${y} width=${width} height=${height}
      role="img" aria-label=${text} data-dataset-index=${datasetIndex} data-index=${index}
      @pointermove=${() => this.chartSync.publish(this.datumLabel(datasetIndex, index), index)}
      >${this.markTitle(text)}</rect>`;
  }

  private renderCategoryGap(index: number, left: number, right: number, y: number, height: number) {
    const text = this.withBandContext(this.categoryGapText(index), index);
    const markIndex = this.categoryInteraction ? this.categoryMarkIndexes().get(index)! : this.markIndexMap().get(`-1:${index}`)!;
    return svg`<rect part="category-gap" x=${left} y=${y} width=${Math.max(0, right - left)} height=${height}
      role="img" aria-label=${text} data-mark-index=${markIndex} data-index=${index}
      tabindex=${markIndex === this.normalizedMarkIndex() ? '0' : '-1'}
      @pointermove=${() => this.chartSync.publish(this.displayLabels[index] ?? '', index)}
      @focus=${() => this.onMarkFocus(markIndex)}
      @keydown=${(event: KeyboardEvent) => this.onPointKeyDown(event, -1, index, markIndex)}
      >${this.markTitle(text)}</rect>`;
  }

  private hoverBand(event: PointerEvent, start: number, end: number): void {
    if (!this.chartSync.enabled) return;
    const matrix = this.svgEl?.getScreenCTM();
    if (!matrix?.a) return;
    const x = (event.clientX - matrix.e) / matrix.a;
    let distance = Infinity;
    let nearest: number | undefined;
    for (const [index, position] of this.syncCategoryPositions) {
      if (index < start || index > end) continue;
      const delta = Math.abs(position - x);
      if (delta < distance) { distance = delta; nearest = index; }
    }
    if (nearest !== undefined) this.chartSync.publish(this.displayLabels[nearest] ?? '', nearest);
  }

  private publishSyncMark(mark: InteractiveMark): void {
    this.chartSync.publish(mark.label, mark.index);
  }

  private syncPresentation(label: string, sourceIndex?: number): ChartSyncPresentation | undefined {
    const marks = this.interactiveMarks();
    let index = sourceIndex ?? undefined;
    if (index === undefined) {
      for (const mark of marks) {
        if (mark.label === label && (index === undefined || mark.index < index)) index = mark.index;
      }
    }
    if (!this.svgEl) return undefined;
    const gapMarks = this.svgEl.querySelectorAll<SVGRectElement>('[part="gap-mark"]');
    if (sourceIndex === undefined) {
      for (const gap of gapMarks) {
        const candidate = Number(gap.dataset['index']);
        if (this.displayLabels[candidate] === label && (index === undefined || candidate < index)) index = candidate;
      }
    }
    if (sourceIndex === undefined && this.bandRanges.length) {
      for (const candidate of this.syncCategoryPositions.keys()) {
        if ((index === undefined || candidate < index) && this.displayLabels[candidate] === label &&
          this.bandRanges.some(range => range.start <= candidate && candidate <= range.end)) index = candidate;
      }
    }
    if (index === undefined || this.displayLabels[index] !== label) return undefined;
    const matched = marks.filter((mark): mark is InteractiveMark & { value: number } =>
      mark.index === index && mark.value !== null);
    const context = this.bandContext(index);
    const categoryGap = this.svgEl.querySelector<SVGRectElement>(`[part="category-gap"][data-index="${index}"]`);
    const gaps = Array.from(gapMarks).filter(gap => Number(gap.dataset['index']) === index);
    const target = categoryGap ?? gaps[0] ?? (matched.length ? this.svgEl.querySelector<SVGGraphicsElement>(
      `[data-dataset-index="${matched[0]!.datasetIndex}"][data-index="${index}"]`,
    ) : context.length && this.syncCategoryPositions.has(index) ? this.svgEl : undefined);
    const container = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!target || !container || !target.getClientRects().length) return undefined;
    const bounds = container.getBoundingClientRect();
    const matrix = this.svgEl.getScreenCTM();
    if (!matrix) return undefined;
    const presentation = {
      container,
      x: matrix.a * (this.syncCategoryPositions.get(index) ?? 0) + matrix.e - bounds.left + container.scrollLeft,
      top: matrix.d * this.syncPlot.y + matrix.f - bounds.top + container.scrollTop,
      height: Math.abs(matrix.d * this.syncPlot.height),
    };
    if (this.withoutTooltip) return presentation;
    const rows = matched.map((mark) => {
      const series = this.displayDatasets[mark.datasetIndex]?.label ?? '';
      return this.resolvePointText(mark.label, mark.value, mark.datasetIndex, mark.index) ??
        this.localize('liteChartBarLabel', undefined, {
          series, label: mark.label, value: formatChartValue(mark.value, this.effectiveLocale),
        });
    });
    for (const gap of gaps) rows.push(this.gapLabel(Number(gap.dataset['datasetIndex']), index));
    if (categoryGap) rows.push(this.localize('noData'));
    rows.push(...context);
    return { ...presentation, tooltip: { title: label, rows } };
  }

  private onPointKeyDown(e: KeyboardEvent, datasetIndex: number, index: number, markIndex: number, category?: InteractiveMark): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (this.zoomKeyboard(e, category?.index ?? index)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.onMarkFocus(markIndex);
      if (category) this.emitCategory(category);
      else if (datasetIndex >= 0) this.emitPoint(datasetIndex, index);
      return;
    }
    const marks = this.navigationMarks();
    if (!marks.length) return;
    // Arrow keys follow what is painted. Category plots keep their marks left-to-right in every
    // direction (only the value axis moves to the right edge), so ArrowRight must keep reaching
    // the mark to the right under RTL as well; swapping there sent ArrowLeft to the right-hand
    // neighbour. Prepared ordered series mirror their x axis under RTL, and pie/doughnut sweeps
    // have no horizontal order, so those keep the logical swap from the RTL key convention.
    const mirrored = this.effectiveDirection === 'rtl' && (this.polar || this.preparedModel?.kind === 'series');
    const forwardKey = mirrored ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = mirrored ? 'ArrowRight' : 'ArrowLeft';
    let next = markIndex;
    if (e.key === forwardKey || e.key === 'ArrowDown') next = Math.min(marks.length - 1, markIndex + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp') next = Math.max(0, markIndex - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = marks.length - 1;
    else return;
    // At the first or last rendered mark, a zoomed window pans to reveal the next category instead.
    if (next === markIndex && e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && this.zoomPanKeyboard(e, marks[markIndex])) return;
    e.preventDefault();
    this.focusMark(next);
  }

  private formatValueAxisTick(value: number): string {
    // This chart has exactly one value scale, but the formatter contract is shared with
    // `<lr-chart>`, where it is the field that tells a dual-axis formatter which unit to render.
    // Naming it here too is what lets one formatter serve both components unchanged.
    return callerFormatterText(this.formatter, { value, surface: 'tick', axis: 'y' }) ??
      callerFormatterText(this.tickFormat, value) ?? formatTick(value, this.effectiveLocale);
  }

  private renderGrid(
    plotX: number,
    plotY: number,
    plotW: number,
    plotH: number,
    ticks: readonly FormattedValueAxisTick[],
    lo: number,
    hi: number,
    showGrid: boolean,
  ) {
    const rtl = this.effectiveDirection === 'rtl';
    return ticks.map(({ value, label }) => {
      const y = plotY + plotH - this.valueFraction(value, lo, hi) * plotH;
      return svg`
        ${showGrid ? svg`<line part="grid-line" data-axis="y" x1=${plotX} y1=${y} x2=${plotX + plotW} y2=${y}></line>` : nothing}
        <text
          part="axis-label"
          data-axis="y"
          x=${rtl ? plotX + plotW + VALUE_AXIS_TICK_OFFSET : plotX - VALUE_AXIS_TICK_OFFSET}
          y=${y}
          text-anchor="end"
          dominant-baseline="middle"
        >${label}</text>
      `;
    });
  }

  /**
   * `slot` is the per-category width to lay bars out against — either the
   * measured-width-derived `plotW / n` (`layout="fit"`) or the fixed
   * `barWidth` (`layout="scroll"`), computed once by the caller
   * (`renderChart()`) and handed to both this method and the category-label
   * x-position calc so the two can never drift apart from each other.
   */
  private renderBars(
    plotX: number,
    plotY: number,
    plotH: number,
    plotW: number,
    slot: number,
    lo: number,
    hi: number,
    barOrigins: ReadonlyMap<number, number>,
    recordSample: ReturnType<LyraLiteChart['recordSample']>,
    selectedIndices: ReadonlySet<number>,
  ) {
    const prepared = this.preparedModel;
    const groupCount = this.stacked || prepared?.kind === 'series' ? 1 : Math.max(1, recordSample.seriesIndexes.length);
    // barGapRatio is a fraction of a category slot (groupW = slot * (1 - groupGap)) -- clamped to
    // [0, 1] so a non-finite or out-of-range value can't invert groupW negative (>1) or leave no
    // gap logic at all (<0), either of which would corrupt every bar's x-position/width below.
    const groupGap = finiteRange(this.barGapRatio ?? BAR_GROUP_GAP, BAR_GROUP_GAP, 0, 1);
    const groupW = slot * (1 - groupGap);
    // Keep ordinary gaps while reserving at least half of a crowded group's allocation for bars.
    const barGap = groupCount > 1 ? Math.min(BAR_GAP * slot, groupW / (2 * (groupCount - 1))) : 0;
    const barW = (groupW - barGap * (groupCount - 1)) / groupCount;
    const byCategory = this.categoryInteraction;
    const categoryMarks = byCategory ? this.navigationMarks() : [];
    const categoryIndexes = byCategory ? this.categoryMarkIndexes() : undefined;
    const markIndexes = byCategory ? undefined : this.markIndexMap();
    const activeMarkIndex = this.normalizedMarkIndex();
    // Hoisted out of the per-bar loop: the whole SVG re-renders on every reactive change
    // (including each roving-tabindex arrow-key move), so a formatter lookup per bar would
    // repeat for every mark on every one of those passes.
    const numberFormat = getNumberFormat(this.effectiveLocale);
    // minBarHeight is a non-negative pixel floor, or undefined when unset -- resolved once per
    // render pass (not per bar/segment) since every usage below needs the same normalized value.
    const minBarHeight = this.effectiveMinBarHeight();
    // Nonlinear stacks transform each category's total once before sharing the resulting height
    // among its segments. The square-root branch retains independent positive/negative totals.
    const stackedSqrt = this.stacked && this.scale === 'sqrt';
    const stackedLog = this.stacked && this.scale === 'logarithmic';
    const domainMax = hi > 0 ? hi : 1;
    // Mirrors domainMax's fallback, but for the negative side: the magnitude of the domain's own
    // negative floor, or 1 when there's no negative extent at all (unused in that case).
    const negDomainMax = lo < 0 ? -lo : 1;
    // Square-root and linear bars share the linear zero baseline. A logarithmic stack starts at
    // the plot bottom, where its nonpositive values and logarithmic floor are pinned.
    const zeroY = plotY + plotH - (stackedLog ? 0 : domainFraction(0, lo, hi)) * plotH;
    const clampSvgCoordinate = (value: number, fallback = zeroY) =>
      finiteRange(value, fallback, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH);
    const clampSvgLength = (value: number) =>
      finiteRange(value, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
    // Available pixel room on each side of the zero line -- the positive stack's compressed height is
    // scaled against posAvailH (not the full plotH) so it stops at the zero line instead of bleeding
    // into the negative side's own region, and likewise for the negative stack against negAvailH.
    const posAvailH = zeroY - plotY;
    const negAvailH = plotY + plotH - zeroY;
    const posTotals = new Map<number, number>();
    const negTotals = new Map<number, number>();
    if (stackedSqrt || stackedLog) {
      for (const i of recordSample.rowIndexes) {
        let pos = 0;
        let neg = 0;
        for (const datasetIndex of recordSample.seriesIndexes) {
          const s = this.displayDatasets[datasetIndex]!;
          const v = s.data[i];
          if (v == null || !Number.isFinite(v)) continue;
          if (this.skipZero && v === 0) continue;
          if (v >= 0) pos = finiteAdd(pos, v);
          else neg = finiteAdd(neg, v);
        }
        posTotals.set(i, pos);
        negTotals.set(i, neg);
      }
    }

    const gaps: TemplateResult[] = [];
    const bars: TemplateResult[] = [];
    for (const i of recordSample.rowIndexes) {
      if (recordSample.missing.has(i)) continue;
      // The pre-resolved origin (one per sampled row, since bars are always band-centered) keeps
      // the normal slot fallback while a public callback runs once and never leaks non-finite
      // coordinates.
      const origin = barOrigins.get(i)!;
      const slotStart = origin + (slot - groupW) / 2;
      const segments: TemplateResult[] | undefined = byCategory ? [] : undefined;
      // Running PIXEL cursors for stacked bars: each segment's own edge derives from wherever the
      // previous (possibly minBarHeight-floored) segment actually ended on screen, not from
      // re-deriving position from cumulative value -- this is what makes a floored segment's
      // inflation "push" the next segment instead of being silently overdrawn by it.
      let posPixelTop = zeroY;
      let negPixelBottom = zeroY;
      const posTotal = posTotals.get(i) ?? 0;
      const negTotal = -(negTotals.get(i) ?? 0);
      // sqrt-compressed pixel height of this category's positive/negative stack total, computed once
      // per category (not per segment) -- see barValueToY()'s doc comment for why this differs from
      // per-segment cumulative sqrt. Scaled against each side's own available room
      // (posAvailH/negAvailH), not the full plotH, so the compressed stack stops at the zero line.
      const posCompressedH = stackedSqrt
        ? Math.sqrt(Math.min(domainMax, posTotal) / domainMax) * posAvailH
        : 0;
      const negCompressedH = stackedSqrt
        ? Math.sqrt(Math.min(negDomainMax, negTotal) / negDomainMax) * negAvailH
        : 0;
      const logStackH = stackedLog ? this.valueFraction(posTotal, lo, hi) * plotH : 0;
      // Normalize by the finite signed total before summing shares: the raw sum may saturate at
      // +/-Number.MAX_VALUE, but its displayed extent must still be partitioned exactly once.
      let posShareTotal = 0;
      let negShareTotal = 0;
      if ((stackedSqrt || stackedLog) && (posTotal > 0 || (stackedSqrt && negTotal > 0))) {
        for (const datasetIndex of recordSample.seriesIndexes) {
          const value = this.displayDatasets[datasetIndex]?.data[i];
          if (value == null || !Number.isFinite(value)) continue;
          if (value > 0 && posTotal > 0) posShareTotal += value / posTotal;
          else if (stackedSqrt && value < 0 && negTotal > 0) negShareTotal += -value / negTotal;
        }
      }
      recordSample.seriesIndexes.forEach((di, sampledDatasetIndex) => {
        const s = this.displayDatasets[di]!;
        const v = s.data[i];
        if (v === null && this.displaysGaps(s) && (prepared?.kind !== 'series' || prepared.series[di]?.samples[i])) {
          const x = prepared?.kind === 'series' ? this.preparedX(di, i, plotX + barW / 2, Math.max(0, plotW - barW)) - barW / 2
            : this.stacked ? slotStart : slotStart + sampledDatasetIndex * (barW + barGap);
          gaps.push(this.renderGap(di, i, x, plotY, barW, plotH));
        }
        if (v == null || !Number.isFinite(v)) return;
        if (this.skipZero && v === 0) return;
        const color = sanitizeCssColor(s.colors?.[i]) ?? this.colorFor(di, s);
        const paint = this.forcedColors() ? `url(#${this.forcedColorPatternId}-${di})` : color;
        let rectX: number;
        let y1: number;
        let y2: number;
        if (this.stacked) {
          rectX = slotStart;
          let naturalH: number;
          if (stackedSqrt) {
            // Split the category's compressed signed total linearly by each segment's normalized
            // share, then stack via the signed pixel cursor so minBarHeight pushes later segments.
            naturalH = v > 0 && posShareTotal > 0
              ? (v / posTotal / posShareTotal) * posCompressedH
              : v < 0 && negShareTotal > 0
                ? (-v / negTotal / negShareTotal) * negCompressedH
                : 0;
          } else if (stackedLog) {
            // Map the positive total once, then partition that extent by raw positive shares.
            // The pixel cursor preserves the opt-in floor's push/overflow behavior.
            naturalH = v > 0 && posShareTotal > 0 ? (v / posTotal / posShareTotal) * logStackH : 0;
          } else if (v >= 0) {
            // A segment's own proportional height (linear scale) depends only on its own value,
            // not on where it sits in the stack -- compute it in isolation, floor it, then stack
            // from the running pixel cursor rather than from cumulative value.
            naturalH = clampSvgLength(
              Math.max(0, zeroY - this.barValueToY(v, plotY, plotH, lo, hi)),
            );
          } else {
            naturalH = clampSvgLength(
              Math.max(0, this.barValueToY(v, plotY, plotH, lo, hi) - zeroY),
            );
          }
          const segH = clampSvgLength(
            minBarHeight != null && v !== 0 && naturalH < minBarHeight ? minBarHeight : naturalH,
          );
          if (v >= 0) {
            y2 = posPixelTop;
            y1 = clampSvgCoordinate(finiteAdd(posPixelTop, -segH), posPixelTop);
            posPixelTop = y1;
          } else {
            y1 = negPixelBottom;
            y2 = clampSvgCoordinate(finiteAdd(negPixelBottom, segH), negPixelBottom);
            negPixelBottom = y2;
          }
        } else {
          rectX = prepared?.kind === 'series' ? this.preparedX(di, i, plotX + barW / 2, Math.max(0, plotW - barW)) - barW / 2 : slotStart + sampledDatasetIndex * (barW + barGap);
          const zeroClamped = Math.min(hi, Math.max(lo, 0));
          const barValLo = Math.min(zeroClamped, v);
          const barValHi = Math.max(zeroClamped, v);
          y1 = this.barValueToY(barValHi, plotY, plotH, lo, hi);
          y2 = this.barValueToY(barValLo, plotY, plotH, lo, hi);
        }
        rectX = clampSvgCoordinate(rectX, plotX);
        y1 = clampSvgCoordinate(y1);
        y2 = clampSvgCoordinate(y2);
        const label = this.datumLabel(di, i);
        const custom = this.resolvePointText(label, v, di, i);
        const barText =
          custom ??
          this.localize('liteChartBarLabel', undefined, {
            series: normalizeLabel(s.label) ?? this.localize('chartSeriesLabel'),
            label,
            value: formatChartValue(v, this.effectiveLocale, numberFormat),
          });
        const titleText = this.withBandContext(barText, i);
        const w = clampSvgLength(Math.max(0, barW));
        let h = clampSvgLength(Math.max(0, y2 - y1));
        // A nonzero value's segment can round to sub-pixel and become visually indistinguishable
        // from absent -- minBarHeight floors it, pulling its outer edge away from its baseline.
        // The stacked branch above already applies minBarHeight per-segment against a running
        // pixel cursor (so a floored segment "pushes" the next one) -- applying the floor again here
        // would double-apply it. Only the non-stacked path still needs it here.
        if (!this.stacked && minBarHeight != null && v !== 0 && h < minBarHeight) {
          const extra = minBarHeight - h;
          if (v < 0 && this.scale !== 'logarithmic') {
            y2 = clampSvgCoordinate(finiteAdd(y2, extra), y2);
          } else {
            y1 = clampSvgCoordinate(finiteAdd(y1, -extra), y1);
          }
          h = clampSvgLength(Math.max(0, y2 - y1));
        }
        const selected = selectedIndices.has(i);
        if (segments) {
          const title = this.markTitle(titleText);
          segments.push(this.roundedBars
            ? svg`<path part="bar" d=${this.roundedBarPath(rectX, y1, w, h)} fill=${paint} style=${styleMap({ color })}
                aria-hidden="true" ?data-selected=${selected} data-dataset-index=${di} data-index=${i}>${title}</path>`
            : svg`<rect part="bar" x=${rectX} y=${y1} width=${w} height=${h} fill=${paint} style=${styleMap({ color })}
                aria-hidden="true" ?data-selected=${selected} data-dataset-index=${di} data-index=${i}>${title}</rect>`);
          return;
        }
        const markIndex = markIndexes!.get(`${di}:${i}`)!;
        const intraGroupSpacing = barW + barGap;
        const crossCategorySpacing =
          slot - Math.max(0, groupCount - 1) * intraGroupSpacing;
        const horizontalSpacing = Math.max(
          0,
          groupCount > 1
            ? Math.min(intraGroupSpacing, crossCategorySpacing)
            : slot,
        );
        const hitWidth = clampSvgLength(Math.max(w, Math.min(24, horizontalSpacing)));
        // Stacked segments share one x lane, so a 24px vertical floor would overlap and make the
        // later-painted segment steal pointer input from its neighbor. The visual segment itself
        // remains the hit target in that constrained case.
        const hitHeight = this.stacked ? h : clampSvgLength(Math.max(24, h));
        const hitX = clampSvgCoordinate(rectX - (hitWidth - w) / 2, rectX);
        const hitY = clampSvgCoordinate(y1 - (hitHeight - h) / 2, y1);
        const hitTarget = svg`
          <rect
            data-mark-hit-target="bar"
            aria-hidden="true"
            x=${hitX}
            y=${hitY}
            width=${hitWidth}
            height=${hitHeight}
            @click=${() => { if (prepared === this.preparedModel) this.emitPoint(di, i); }}
          ></rect>
        `;
        bars.push(
          this.roundedBars
            ? svg`
          <g class="mark-hit-group" @pointermove=${() => this.publishSyncMark({ datasetIndex: di, index: i, label, value: v })}>
            ${hitTarget}
            <path
              part="bar"
              d=${this.roundedBarPath(rectX, y1, w, h)}
              fill=${paint}
              style=${styleMap({ color })}
              tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
              role="button"
              aria-label=${titleText}
              aria-pressed=${selected ? 'true' : 'false'}
              ?data-selected=${selected}
              data-mark-index=${markIndex}
              data-dataset-index=${di}
              data-index=${i}
              @click=${() => { if (prepared === this.preparedModel) this.emitPoint(di, i); }}
              @focus=${() => this.onMarkFocus(markIndex)}
              @keydown=${(e: KeyboardEvent) => { if (prepared === this.preparedModel) this.onPointKeyDown(e, di, i, markIndex); }}
            >${this.markTitle(titleText)}</path>
          </g>
        `
            : svg`
          <g class="mark-hit-group" @pointermove=${() => this.publishSyncMark({ datasetIndex: di, index: i, label, value: v })}>
            ${hitTarget}
            <rect
              part="bar"
              x=${rectX}
              y=${y1}
              width=${w}
              height=${h}
              fill=${paint}
              style=${styleMap({ color })}
              tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
              role="button"
              aria-label=${titleText}
              aria-pressed=${selected ? 'true' : 'false'}
              ?data-selected=${selected}
              data-mark-index=${markIndex}
              data-dataset-index=${di}
              data-index=${i}
              @click=${() => { if (prepared === this.preparedModel) this.emitPoint(di, i); }}
              @focus=${() => this.onMarkFocus(markIndex)}
              @keydown=${(e: KeyboardEvent) => { if (prepared === this.preparedModel) this.onPointKeyDown(e, di, i, markIndex); }}
            >${this.markTitle(titleText)}</rect>
          </g>
        `,
        );
      });
      if (segments?.length && categoryIndexes) {
        const markIndex = categoryIndexes.get(i)!;
        const mark = categoryMarks[markIndex]!;
        const label = normalizeLabel(callerFormatterText(this.categoryText, mark.label, i))
          ?? normalizeLabel(mark.label) ?? numberFormat.format(i + 1);
        const name = this.withBandContext(label, i);
        const current = (event: Event) => prepared === this.preparedModel &&
          (event.currentTarget as SVGGElement).getRootNode() === this.renderRoot;
        bars.push(svg`<g part="category-target" class="mark-hit-group" role="button"
          aria-label=${name} aria-pressed=${String(selectedIndices.has(i))}
          tabindex=${activeMarkIndex === markIndex ? '0' : '-1'} data-mark-index=${markIndex} data-index=${i}
          @click=${(e: MouseEvent) => { if (current(e)) this.emitCategory(mark); }}
          @focus=${() => this.onMarkFocus(markIndex)}
          @pointermove=${() => this.publishSyncMark(mark)}
          @keydown=${(e: KeyboardEvent) => { if (current(e)) this.onPointKeyDown(e, mark.datasetIndex, i, markIndex, mark); }}>
          <rect data-mark-hit-target="category" aria-hidden="true" x=${slotStart} y=${plotY}
            width=${groupW} height=${plotH}>${this.markTitle(name)}</rect>
          ${segments}
        </g>`);
      }
    }
    return gaps.length ? [gaps, bars] : bars;
  }

  private renderLines(
    plotX: number,
    plotY: number,
    plotW: number,
    plotH: number,
    lo: number,
    hi: number,
    recordSample: ReturnType<LyraLiteChart['recordSample']>,
    selectedIndices: ReadonlySet<number>,
    categoryX: (index: number) => number,
    categoryPitch: number,
  ) {
    const n = this.recordCount();
    const prepared = this.preparedModel;
    const xFor = (i: number, datasetIndex: number) => prepared?.kind === 'series' ? this.preparedX(datasetIndex, i, plotX, plotW) : categoryX(i);
    const yFor = (v: number) => plotY + plotH - this.valueFraction(v, lo, hi) * plotH;
    const markIndexes = this.markIndexMap();
    const activeMarkIndex = this.normalizedMarkIndex();
    // Hoisted out of the per-point loop for the same reason as renderBars(): the whole SVG
    // re-renders per reactive change, so this would otherwise repeat per point per pass.
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const gaps: TemplateResult[] = [];
    const hitPoints: LineHitPoint[] = [];
    recordSample.seriesIndexes.forEach((datasetIndex) => {
      const series = this.displayDatasets[datasetIndex];
      if (!series || this.boundOnly(datasetIndex)) return;
      recordSample.rowIndexes.forEach((index) => {
        const value = series.data[index];
        if (value == null || !Number.isFinite(value)) return;
        hitPoints.push({
          datasetIndex,
          index,
          x: xFor(index, datasetIndex),
          y: yFor(value),
        });
      });
    });

    const lines = recordSample.seriesIndexes.map((di) => {
      const s = this.displayDatasets[di];
      if (!s || this.boundOnly(di)) return nothing;
      const color = this.colorFor(di, s);
      let d = '';
      let penDown = false;
      let previousSourceIndex = -1;
      recordSample.rowIndexes.forEach((i) => {
        const v = s.data[i];
        if (v == null || !Number.isFinite(v)) {
          penDown = false;
          previousSourceIndex = i;
          return;
        }
        // The bounded sampler can omit the source index that carries a real null/non-finite gap.
        // Scan each skipped interval once so a pair of sampled finite neighbors never invents a
        // continuous segment across missing source data. Across the ordered sample this remains a
        // single linear pass over the source series, not one scan per sampled point.
        if (penDown && previousSourceIndex >= 0 && i > previousSourceIndex + 1) {
          for (let skipped = previousSourceIndex + 1; skipped < i; skipped++) {
            const candidate = s.data[skipped];
            if (candidate == null || !Number.isFinite(candidate)) {
              penDown = false;
              break;
            }
          }
        }
        const cmd = penDown ? 'L' : 'M';
        d += `${cmd}${xFor(i, di)},${yFor(v)} `;
        penDown = true;
        previousSourceIndex = i;
      });
      const dots = recordSample.rowIndexes.map((i) => {
        const v = s.data[i];
        if (!recordSample.missing.has(i) && v === null && this.displaysGaps(s) && (prepared?.kind !== 'series' || prepared.series[di]?.samples[i])) {
          const width = Math.min(categoryPitch, plotW, 8);
          const x = Math.max(plotX, Math.min(plotX + plotW - width, xFor(i, di) - width / 2));
          gaps.push(this.renderGap(di, i, x, plotY, width, plotH));
        }
        if (v == null || !Number.isFinite(v)) return nothing;
        const label = this.datumLabel(di, i);
        const custom = this.resolvePointText(label, v, di, i);
        const barText =
          custom ??
          this.localize('liteChartBarLabel', undefined, {
            series: normalizeLabel(s.label) ?? this.localize('chartSeriesLabel'),
            label,
            value: formatChartValue(v, this.effectiveLocale, numberFormat),
          });
        const titleText = this.withBandContext(barText, i);
        const markIndex = markIndexes.get(`${di}:${i}`)!;
        const selected = selectedIndices.has(i);
        const cx = xFor(i, di);
        const cy = yFor(v);
        return svg`
          <g class="mark-hit-group" @pointermove=${() => this.publishSyncMark({ datasetIndex: di, index: i, label, value: v })}>
            <circle
              data-mark-hit-target="point"
              aria-hidden="true"
              cx=${cx}
              cy=${cy}
              r=${n > 1 ? Math.min(12, categoryPitch / 2) : 12}
                @click=${(event: MouseEvent) => { if (prepared === this.preparedModel) this.emitNearestLinePoint(event, hitPoints, di, i); }}
            ></circle>
            <circle
              part="point"
              cx=${cx}
              cy=${cy}
              fill=${color}
              style=${styleMap({ color })}
              tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
              role="button"
              aria-label=${titleText}
              aria-describedby=${this.timeComparison && this.timeAxis && prepared?.kind === 'series' && !this.withoutTooltip ? this.comparisonOutputId : nothing}
              aria-pressed=${selected ? 'true' : 'false'}
              ?data-selected=${selected}
              data-mark-index=${markIndex}
              data-dataset-index=${di}
              data-index=${i}
              @click=${(event: MouseEvent) => { if (prepared === this.preparedModel) this.emitNearestLinePoint(event, hitPoints, di, i); }}
              @focus=${() => this.onMarkFocus(markIndex)}
              @keydown=${(e: KeyboardEvent) => { if (prepared === this.preparedModel) this.onPointKeyDown(e, di, i, markIndex); }}
            >${this.markTitle(titleText)}</circle>
          </g>
        `;
      });
      return svg`<path
        part="line"
        d=${d.trim()}
        stroke=${color}
        stroke-dasharray=${this.markDash(di)}
      ></path>${dots}`;
    });
    if (this.timeComparison && this.timeAxis && prepared?.kind === 'series') {
      const domains = prepared.series.flatMap(series => series.xDomain ? [series.xDomain] : []);
      const min = Math.min(...domains.map(domain => domain.min)), max = Math.max(...domains.map(domain => domain.max));
      if (Number.isFinite(min) && Number.isFinite(max)) {
        this.comparisonBounds = { left: plotX, width: plotW, min, max };
        const x = (time: number) => {
          const t = min === max ? 0.5 : domainFraction(time, min, max);
          return plotX + (this.effectiveDirection === 'rtl' ? 1 - t : t) * plotW;
        };
        const bands = Array.isArray(this.timeComparison.bands)
          ? this.timeComparison.bands.slice(0, recordSample.seriesIndexes.length).map(band => {
              if (!band) return nothing;
              const low = recordSample.seriesIndexes.find(i => prepared.series[i]?.id === band.lower);
              const high = recordSample.seriesIndexes.find(i => prepared.series[i]?.id === band.upper);
              if (low === undefined || high === undefined) return nothing;
              const path = timeBandPath(prepared.series[low]!, prepared.series[high]!, x, yFor);
              if (!path) return nothing;
              const label = normalizeLabel(band.label);
              return svg`<path part="time-band" role=${label ? 'img' : nothing} aria-label=${label ?? nothing} aria-hidden=${label ? nothing : 'true'} d=${path}
                fill=${this.colorFor(low, this.displayDatasets[low]!)} fill-opacity=${finiteRange(band.opacity ?? 0.2, 0.2, 0, 1)}></path>`;
            })
          : undefined;
        return [bands, gaps, lines];
      }
    }
    return gaps.length ? [gaps, lines] : lines;
  }

  override render(): TemplateResult {
    this.comparisonBounds = undefined;
    this.refreshPreparedModel();
    if (this.loading) return html`<div part="base" data-loading><span class="lr-loading-block" part="loading" aria-hidden="true"></span></div>`;
    if (this.preparedInvalid) return html`<div part="base"><p part="description error">${this.localize('chartPreparedUnavailable')}</p></div>`;
    // Lit already tracks every reactive input, including function-valued
    // properties such as `tickFormat` and `barX`. Returning a cached
    // TemplateResult here would make callback replacement invisible and
    // serializing arbitrary data would throw for circular objects/BigInt.
    // Rendering this small SVG template is cheaper and more correct than a
    // lossy content fingerprint.
    return this.renderChart();
  }

  private resolvedValueAxisGutter(
    ticks: readonly FormattedValueAxisTick[],
    measuredWidth: number,
    tickSize: number,
    font: string,
  ): number {
    if (typeof this.valueAxisGutter === 'number') {
      return finiteRange(
        this.valueAxisGutter,
        PAD_LEFT,
        0,
        MAX_SCROLL_CONTENT_WIDTH,
      );
    }
    if (ticks.length === 0) return PAD_LEFT;
    const auto = this.valueAxisGutter === 'auto';
    if (!auto && this.valueAxisGutter !== undefined && this.valueAxisGutter !== null) return PAD_LEFT;

    let widest = 0;
    for (const tick of ticks) {
      widest = Math.max(widest, measureTickLabel(tick.label, font, tickSize, this.ownerDocument));
    }
    // Unset only grows when the 36px default would clip a label; `'auto'` adds breathing room.
    const requested = Math.ceil(widest) + VALUE_AXIS_TICK_OFFSET + (auto ? AUTO_VALUE_AXIS_SAFETY_INSET : 0);
    if (!auto && requested <= PAD_LEFT) return PAD_LEFT;
    const maximum = this.layout === 'scroll'
      ? MAX_AUTO_VALUE_AXIS_GUTTER
      : Math.max(
          PAD_LEFT,
          Math.min(
            MAX_AUTO_VALUE_AXIS_GUTTER,
            measuredWidth * MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION,
          ),
        );
    return finiteRange(requested, PAD_LEFT, PAD_LEFT, maximum);
  }

  /** The widest rendered category label under the deterministic per-character estimate. */
  private widestEstimatedCategoryLabel(renderedIndexes: readonly number[]): number {
    return widestEstimatedCategoryLabel(this.displayLabels, renderedIndexes, APPROX_LABEL_CHARACTER_WIDTH);
  }

  /** Indexes retained by `maxLabels`, selected from the generated mark sample so an independently
   * sampled domain cannot erase requested labels at a later set intersection. The generated mark
   * sample caps the useful result at 1,000, so this selector must do the same rather than allocate
   * an arbitrary consumer-supplied `maxLabels` count. In auto mode the rendered source indexes and
   * their tick positions (`tickX`) supply a deterministic selection that keeps the estimated
   * breathing room between every adjacent pair of labels, measuring each where it is anchored.
   * `undefined` means every *sampled* label renders, preserving the default and non-finite-value
   * behavior. */
  private visibleLabelIndexes(
    n: number,
    plotW: number,
    renderedIndexes: readonly number[],
    tickX?: (index: number) => number,
    offset = 0,
  ): Set<number> | undefined {
    if (this.maxLabels == null) return undefined;
    let estimatedWidth: number | undefined;
    let positions: number[] | undefined;
    if (this.maxLabels === 'auto' && tickX && n > 1) {
      estimatedWidth = this.widestEstimatedCategoryLabel(renderedIndexes);
      if (estimatedWidth > 0) positions = renderedIndexes.map(tickX);
    }
    return visibleCategoryLabelIndexes(
      n,
      plotW,
      renderedIndexes,
      this.displayLabels,
      this.maxLabels,
      positions,
      CATEGORY_LABEL_SELECTION_BOUNDS,
      estimatedWidth,
      offset,
    );
  }

  /** A valid `barSlotWidth`, capped so the category run stays finite, or `undefined` to keep the
   *  derived slot. */
  private fixedBarSlotWidth(n: number): number | undefined {
    const requested = typeof this.barSlotWidth === 'number'
      ? finiteNumber(this.barSlotWidth, 0)
      : 0;
    if (requested <= 0) return undefined;
    const maxSlot = n > 0 ? MAX_SCROLL_CONTENT_WIDTH / n : MAX_SCROLL_CONTENT_WIDTH;
    return finiteRange(requested, 0, 0, maxSlot);
  }

  private displayCategoryLabel(label: string, availableWidth: number): string {
    const maxCharacters = Math.max(
      1,
      Math.floor(availableWidth / APPROX_LABEL_CHARACTER_WIDTH),
    );
    if (label.length <= maxCharacters) return label;
    if (maxCharacters === 1) return '…';
    return `${label.slice(0, maxCharacters - 1)}…`;
  }

  private renderPolarPlot(width: number, height: number) {
    const cx = width / 2, cy = height / 2;
    const outer = Math.min(cx, cy) * 0.96;
    const inner = this.effectiveType === 'doughnut' ? outer * 0.58 : 0;
    const marks = this.interactiveMarks();
    this.syncCategoryPositions.clear();
    this.bandRanges = [];
    this.syncPlot = { y: cy - outer, height: 2 * outer };
    if (!marks.length) {
      return svg`<text part="axis-label" x=${cx} y=${cy} text-anchor="middle"
        dominant-baseline="central">${this.localize(this.displayDatasets.length > 1 ? 'chartRenderUnavailable' : 'noData')}</text>`;
    }
    const series = this.displayDatasets[0]!;
    const bounds = this.sliceBoundaries(series);
    const prepared = this.preparedModel;
    const type = this.effectiveType;
    const current = () => this.effectiveType === type && series === this.displayDatasets[0] && prepared === this.preparedModel;
    const active = this.normalizedMarkIndex(marks);
    const selected = new Set(this.selectedIndices);
    const halfCaption = (inner || outer / 2) / Math.SQRT2;
    return svg`${marks.map((mark, ordinal) => {
      const { index, label, value } = mark;
      const sector = polarSector(bounds[index]!, bounds[index + 1]!, cx, cy, outer, inner);
      if (this.syncGroup) this.syncCategoryPositions.set(index, sector.x);
      const color = this.sliceColor(index, series);
      const text = this.resolvePointText(label, value!, 0, index) ?? this.localize('liteChartBarLabel', undefined, {
        series: normalizeLabel(series.label) ?? this.localize('chartSeriesLabel'),
        label, value: formatChartValue(value!, this.effectiveLocale),
      });
      return svg`<path part="slice" d=${sector.d}
        fill=${this.forcedColors() ? `url(#${this.forcedColorPatternId}-${index})` : color}
        style=${styleMap({ color })} role="button" aria-label=${text} aria-pressed=${String(selected.has(index))}
        ?data-selected=${selected.has(index)} tabindex=${ordinal === active ? '0' : '-1'}
        data-dataset-index="0" data-index=${index} data-mark-index=${ordinal}
        @click=${() => { if (current()) this.emitPoint(0, index); }}
        @pointermove=${() => this.publishSyncMark(mark)} @focus=${() => this.onMarkFocus(ordinal)}
        @keydown=${(event: KeyboardEvent) => { if (current()) this.onPointKeyDown(event, 0, index, ordinal); }}
      >${this.markTitle(text)}</path>`;
    })}
    <foreignObject x=${cx - halfCaption} y=${cy - halfCaption} width=${halfCaption * 2} height=${halfCaption * 2}>
      <div part="center"><slot name="center"></slot></div>
    </foreignObject>`;
  }

  private renderSliceLegend(marks: readonly InteractiveMark[]) {
    const series = this.displayDatasets[0];
    if (!series) return nothing;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    return marks.map(({ index, label }, ordinal) => html`<button type="button" part="legend-item" @click=${() => this.focusMark(ordinal)}>
      <span part="legend-swatch" aria-hidden="true" data-encoding=${this.legendEncoding(index)}
        style=${styleMap({ backgroundColor: this.sliceColor(index, series) })}></span>
      ${normalizeLabel(label) ?? numberFormat.format(index + 1)}
    </button>`);
  }

  private renderCartesianPlot(measuredWidth: number, h: number, awaitingFitMeasurement: boolean) {
    const zoom = this.zoomWindow();
    const totalCount = this.recordCount();
    // Plot geometry spans the zoomed window; `offset` maps an original index onto it.
    const offset = zoom?.start ?? 0;
    const n = zoom ? zoom.end - zoom.start + 1 : totalCount;
    const recordSample = this.recordSample();
    const scrollCount = recordSample.rowIndexes.length;
    const { lo, hi, ticks } = this.domain();
    const axes = normalizeChartGrid(this.axes);
    const gridAxes = normalizeChartGrid(this.grid, 'y');
    const showX = axes === 'x' || axes === 'both';
    const showY = axes === 'y' || axes === 'both';
    const showXGrid = showX && (gridAxes === 'x' || gridAxes === 'both') && this.preparedModel?.kind !== 'series';
    // Resolve each formatter exactly once per rendered tick and share that output with automatic
    // gutter sizing and the SVG text. A stateful formatter therefore cannot size one string and
    // then paint a different one in the same render pass.
    const formattedTicks = awaitingFitMeasurement || this.withoutValueAxis || !showY
      ? []
      : ticks.map((value) => ({ value, label: this.formatValueAxisTick(value) }));
    const computed = this.ownerDocument?.defaultView?.getComputedStyle(this);
    const resolvedTickSize = resolveCssTokenLength(computed?.getPropertyValue('--lr-chart-tick-font-size').trim() ||
      computed?.getPropertyValue('--_lr-chart-tick-font-size'), { host: this });
    const tickSize = resolvedTickSize !== undefined && resolvedTickSize > 0 ? resolvedTickSize : DEFAULT_TICK_SIZE;
    // An explicit numeric value remains authoritative. Unset keeps the 36px gutter unless a measured
    // tick label would be clipped by it; `'auto'` sizes from the measured labels within its bounds.
    const tickFont = `${tickSize}px ${computed?.getPropertyValue('--lr-font').trim() || computed?.fontFamily || 'sans-serif'}`;
    const padLeft = this.resolvedValueAxisGutter(formattedTicks, measuredWidth, tickSize, tickFont);
    const resolvedTitleSize = resolveCssTokenLength(computed?.getPropertyValue('--lr-font-size-xs'), { host: this });
    const titleSize = resolvedTitleSize !== undefined && resolvedTitleSize > 0 ? resolvedTitleSize : DEFAULT_TITLE_SIZE;
    const tickOffset = Math.max(24, 2.4 * tickSize);
    const titleSpace = Math.max(14, titleSize * 1.6);
    const axisGutter = padLeft + (showY && this.yLabel ? titleSpace : 0);
    const rtl = this.effectiveDirection === 'rtl';
    const padBottom = tickOffset + Math.max(6, tickSize * 0.6) + (showX && this.xLabel ? titleSpace : 0);
    const plotX = rtl ? PAD_RIGHT : axisGutter;
    const syncedCategories = typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '';
    const bandCentered = this.effectiveType === 'bar' || (this.preparedModel?.kind !== 'series' &&
      (this.categoryAlignment === 'band' || (this.categoryAlignment !== 'edge' && syncedCategories)));
    const bands = this.bandRanges = this.preparedModel?.kind === 'series' ? [] : resolveCategoryBands(
      this.categoryBands, this.preparedModel?.categoryIds ?? this.displayLabels, totalCount,
      zoom || (bandCentered && (this.layout === 'scroll' || (this.effectiveType === 'bar' && this.barX))) ? recordSample.rowIndexes : undefined,
    );

    let w: number;
    let plotW: number;
    let slot: number;
    let fixedSlot: number | undefined;
    if (this.layout === 'scroll') {
      // Fixed-width bars: content width is driven by category count ×
      // barWidth instead of the measured host width, and CAN exceed it --
      // the svg gets an explicit inline-size below (not 100%) and
      // `:host([layout='scroll']) [part='base']` (lite-chart.styles.ts)
      // turns on `overflow-x: auto` so the host scrolls to reveal the rest.
      // barWidth is a non-negative fixed per-bar pixel width -- a non-finite value (NaN/Infinity)
      // falls back to the 32px default; an explicit negative value clamps to 0. Either way the
      // slot width never goes negative or NaN.
      const maxSlot = scrollCount > 0 ? MAX_SCROLL_CONTENT_WIDTH / scrollCount : MAX_SCROLL_CONTENT_WIDTH;
      slot = finiteRange(this.barWidth, 32, 0, maxSlot);
      plotW = scrollCount * slot;
      w = axisGutter + plotW + PAD_RIGHT;
    } else {
      // 'fit' (default): squeeze to the measured host width, byte-for-byte
      // the same computation as before `layout` existed. An opt-in `barSlotWidth` only replaces
      // the derived per-category slot; the SVG keeps the measured width so nothing overflows.
      w = measuredWidth;
      plotW = Math.max(0, w - axisGutter - PAD_RIGHT);
      // A fixed pitch aligns the whole category run with a sibling; a zoomed window spans the plot.
      fixedSlot = this.effectiveType === 'bar' && this.preparedModel?.kind !== 'series' && !zoom ? this.fixedBarSlotWidth(n) : undefined;
      slot = fixedSlot ?? (n > 0 ? plotW / n : 0);
    }
    const selectedIndices = new Set<number>();
    // Only sampled source rows can render a selected mark. Bound work by the same visual ceiling
    // instead of running `includes()` against an unbounded controlled array for every mark.
    const renderedRows = new Set(recordSample.rowIndexes);
    for (let index = 0; index < this.selectedIndices.length; index++) {
      const candidate = this.selectedIndices[index];
      if (
        typeof candidate === 'number' &&
        Number.isInteger(candidate) &&
        renderedRows.has(candidate)
      ) selectedIndices.add(candidate);
    }
    // Resolve a public `barX` callback once in source-index order, after the slot width is known.
    // The same finite origin drives bars and category labels, preventing stateful callbacks from
    // drifting those surfaces apart and keeping hostile values out of SVG geometry.
    const barOrigins = bandCentered && !awaitingFitMeasurement
      ? new Map(recordSample.rowIndexes.map((index, ordinal) => {
          const fallback = plotX + (this.layout === 'scroll' ? ordinal : index - offset) * slot;
          // barX positions the whole category run, so a zoomed window uses its own slots instead.
          const rawCandidate = this.effectiveType === 'bar' && this.preparedModel?.kind !== 'series' && !zoom
            ? callerFormatterResult(this.barX, index)
            : fallback;
          const candidate = typeof rawCandidate === 'number' ? rawCandidate : fallback;
          return [
            index,
            finiteRange(candidate, fallback, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH),
          ] as const;
        }))
      : new Map<number, number>();

    const categoryLabelX = (i: number): number =>
      bandCentered && n > 0
        ? (barOrigins.get(i) ?? plotX + (i - offset) * slot) + slot / 2
        : plotX + (n > 1 ? ((i - offset) / (n - 1)) * plotW : plotW / 2);
    const categoryPitch = bandCentered ? slot : n > 1 ? plotW / (n - 1) : plotW;
    // In scroll layout only sampled rows own a slot, so an unsampled index (an annotation between
    // two sampled rows) interpolates between its sampled neighbours instead of falling back to
    // `sourceIndex * slot`, which lands past the packed plot.
    const sampledRows = recordSample.rowIndexes;
    const annotationX = (index: number): number => {
      if (!(this.layout === 'scroll' && bandCentered) || barOrigins.has(index) || !sampledRows.length) return categoryLabelX(index);
      const after = sampledPosition(sampledRows, index);
      if (after <= 0) return categoryLabelX(sampledRows[0]!);
      if (after >= sampledRows.length) return categoryLabelX(sampledRows.at(-1)!);
      const lower = sampledRows[after - 1]!;
      const upper = sampledRows[after]!;
      const from = categoryLabelX(lower);
      return from + (categoryLabelX(upper) - from) * (index - lower) / (upper - lower);
    };
    const xAnnotationAxis = this.preparedModel?.kind === 'series' || n === 0 ? undefined : {
      min: offset, max: offset + n - 1,
      ...(bandCentered ? { band: slot / 2 } : {}),
      position: (value: number) => {
        const index = Math.floor(value);
        const start = annotationX(index);
        const end = annotationX(Math.ceil(value));
        return finiteRange(start + (end - start) * (value - index), plotX, plotX, plotX + plotW);
      },
    };
    const annotationsSource = awaitingFitMeasurement ? [] : this.resolvedAnnotations();
    // Labelled x annotations get their own rows above the plot (and above any category strip), so
    // a reference label never paints over the tallest mark or another label.
    // Annotation text is styled with --lr-font-size-xs, the same token as the axis titles.
    const annotationSize = titleSize;
    const labelRowHeight = Math.ceil(annotationSize * 1.25) + 4;
    const labelRowRoom = Math.max(0, h - padBottom - PAD_TOP) / 3;
    const labelPlan = planLiteChartAnnotationLabels(annotationsSource, {
      x: xAnnotationAxis, left: plotX, width: plotW, fontSize: annotationSize,
    }, Math.min(MAX_ANNOTATION_LABEL_ROWS, Math.floor(labelRowRoom / labelRowHeight)));
    const labelRowsHeight = labelPlan.rows * labelRowHeight;
    const stripHeight = bands.some(({ band }) => band.placement === 'strip')
      ? Math.min(tickSize * 2, Math.max(0, h - padBottom - PAD_TOP - labelRowsHeight) / 2) : 0;
    const plotY = PAD_TOP + labelRowsHeight + stripHeight;
    const plotH = Math.max(0, h - plotY - padBottom);
    this.syncPlot = { y: plotY, height: plotH };
    const grid = this.renderGrid(plotX, plotY, plotW, plotH, formattedTicks, lo, hi, gridAxes === 'y' || gridAxes === 'both');
    const xGrid = showXGrid && !awaitingFitMeasurement ? recordSample.rowIndexes.map(index => {
      const x = categoryLabelX(index);
      return x < plotX || x > plotX + plotW ? nothing
        : svg`<line part="grid-line" data-axis="x" x1=${x} x2=${x} y1=${plotY} y2=${plotY + plotH}></line>`;
    }) : nothing;
    const annotations = !awaitingFitMeasurement ? renderLiteChartAnnotations(annotationsSource, {
      left: plotX, top: plotY, width: plotW, height: plotH,
      fontSize: annotationSize, locale: this.effectiveLocale,
      labelRows: labelPlan.rows ? { top: PAD_TOP, height: labelRowHeight, plan: labelPlan } : undefined,
      x: xAnnotationAxis,
      y: {
        min: this.scale === 'logarithmic' ? this.logDomainFloor(lo, hi) : lo, max: hi,
        position: value => plotY + plotH - this.valueFraction(value, lo, hi) * plotH,
      },
    }) : nothing;
    const marks =
      awaitingFitMeasurement
        ? []
        : this.effectiveType === 'bar'
        ? this.renderBars(plotX, plotY, plotH, plotW, slot, lo, hi, barOrigins, recordSample, selectedIndices)
        : this.renderLines(plotX, plotY, plotW, plotH, lo, hi, recordSample, selectedIndices, categoryLabelX, categoryPitch);

    if (typeof this.syncGroup === 'string' && this.syncGroup.trim()) {
      for (const index of this.syncCategoryPositions.keys()) {
        if (!renderedRows.has(index)) this.syncCategoryPositions.delete(index);
      }
      for (const index of recordSample.rowIndexes) this.syncCategoryPositions.set(index, categoryLabelX(index));
    } else this.syncCategoryPositions.clear();
    const visibleLabelIndexes = this.visibleLabelIndexes(
      n,
      // A fixed pitch spreads the category ticks over `n * slot`, not the whole plot width.
      fixedSlot === undefined || this.effectiveType !== 'bar' ? plotW : n * slot,
      recordSample.rowIndexes,
      categoryLabelX,
      offset,
    );
    // Which sampled categories actually paint a tick: `max-labels` decimation first, then the
    // public `axisLabelText` callback. Resolved once per index here and reused below so a
    // stateful/counting callback is never invoked twice for the same category.
    const tickOverrides = new Map<number, string | null | undefined>();
    const renderedTickIndexes: number[] = [];
    for (const i of recordSample.rowIndexes) {
      if (visibleLabelIndexes && !visibleLabelIndexes.has(i)) continue;
      if (this.preparedModel?.kind === 'series') continue;
      const label = this.displayLabels[i] ?? '';
      // A public callback's return value is data from outside: only a string is drawn, `null`
      // deliberately draws no tick, and anything else falls back to the source label rather than
      // reaching SVG text as `undefined`/`[object Object]`.
      const rawOverride = callerFormatterResult(this.axisLabelText, label, i);
      const override = rawOverride === null || typeof rawOverride === 'string' ? rawOverride : undefined;
      if (override === null) continue;
      tickOverrides.set(i, override);
      renderedTickIndexes.push(i);
    }
    // A `max-labels` decimation keeps roughly n / renderedTickIndexes.length slots of horizontal
    // space per surviving label, not the one slot every one of the n samples would get if none
    // were dropped -- size the clip to what a survivor actually owns. This average is only the
    // INITIAL estimate: before layout exists (SSR, the pre-hydration render) there is nothing to
    // measure, so it is what ships. Once the chart is actually in the DOM, fitCategoryLabels()
    // (called from updated()) replaces it with a per-tick fit against each survivor's REAL
    // measured neighbor, which is the only thing that can correctly arbitrate a long boundary
    // label against a decimation stride that (thanks to `visibleLabelIndexes()` rounding) is not
    // perfectly even.
    const decimationStride = renderedTickIndexes.length ? n / renderedTickIndexes.length : 1;
    const categoryLabelPitch = decimationStride * categoryPitch;
    const categoryLabelWidth = Math.max(0, categoryLabelPitch - BAR_CORNER_RADIUS);
    const tickFullLabels = renderedTickIndexes.map((i) => {
      const override = tickOverrides.get(i);
      return typeof override === 'string' ? override : this.displayLabels[i] ?? '';
    });
    const tickXs = renderedTickIndexes.map(categoryLabelX);
    const categoryLabels = awaitingFitMeasurement || !showX ? [] : renderedTickIndexes.map((i, position) => {
      const fullLabel = tickFullLabels[position]!;
      const x = tickXs[position]!;
      // The first and last surviving ticks sit AT the plot's own boundary (`plotX` /
      // `plotX + plotW`), not one stride short of it like every other survivor -- they have no
      // neighbor on their outer side, so a centered label there overhangs past the svg's own
      // `overflow: hidden` edge by half its own width. Anchor those two ticks toward the
      // interior instead, the same way the value axis already anchors its own ticks toward the
      // plot rather than centering them. `categoryLabelGrowth()` owns that choice so automatic
      // `max-labels` density measures each boundary label on the side it actually grows.
      //
      // SVG `text-anchor` is direction-relative: under an inherited `direction: rtl`
      // (`this.effectiveDirection`), "start" and "end" swap which visual edge they anchor to (an
      // `end` anchor grows rightward from its point instead of leftward). Category order never
      // mirrors under rtl (`x` above is the same formula either way), but `plotX` itself swaps
      // between the small `PAD_RIGHT` pad and the wide `axisGutter` reserve, so rtl moves the
      // small-clearance boundary from the last tick onto the first one -- the anchor keyword for
      // each boundary index has to swap with direction too, or the fix just relocates the clip.
      const rawGrowth = categoryLabelGrowth(i - offset, n);
      // Band-centered categories (bar charts and band-aligned lines) already sit half a slot
      // inside the plot boundary, so keep boundary ticks centered beneath their bands unless a
      // centered label would actually overflow the SVG outer edge.
      let growth = rawGrowth;
      if (bandCentered && rawGrowth !== 'middle') {
        const outerRoom = Math.max(0, (rawGrowth === 'right' ? x : w - x) - BAR_CORNER_RADIUS / 2);
        let neighborDistance = plotW;
        const step = rawGrowth === 'right' ? 1 : -1;
        for (let k = position + step; k >= 0 && k < tickXs.length; k += step) {
          if (hasCategoryLabelText(tickFullLabels[k])) {
            neighborDistance = Math.abs(tickXs[k]! - x);
            break;
          }
        }
        const halfNeeded = Math.min(
          (fullLabel.length * APPROX_LABEL_CHARACTER_WIDTH) / 2,
          Math.max(0, neighborDistance / 2 - BAR_CORNER_RADIUS / 2),
        );
        if (halfNeeded <= outerRoom) growth = 'middle';
      }
      const textAnchor = growth === 'middle'
        ? 'middle'
        : growth === 'right'
          ? (rtl ? 'end' : 'start')
          : (rtl ? 'start' : 'end');
      const labelExtent = sparseCategoryLabelExtent(
        tickFullLabels,
        tickXs,
        position,
        growth,
        categoryLabelPitch,
        categoryLabelWidth,
        BAR_CORNER_RADIUS,
        MAX_SCROLL_CONTENT_WIDTH,
      );
      const displayLabel = this.displayCategoryLabel(fullLabel, labelExtent);
      return svg`<text
        part="axis-label"
        data-axis="x"
        x=${x}
        y=${plotY + plotH + tickOffset}
        text-anchor=${textAnchor}
        data-label-extent=${labelExtent}
        data-full-label=${fullLabel}
        aria-label=${displayLabel === fullLabel ? nothing : fullLabel}
      >${displayLabel}</text>`;
    });

    const categoryBounds = (start: number, end: number) => {
      const half = categoryPitch / 2;
      const a = categoryLabelX(start);
      const b = categoryLabelX(end);
      return [Math.max(plotX, Math.min(a, b) - half), Math.min(plotX + plotW, Math.max(a, b) + half)] as const;
    };
    const bandLayers = !bands.length || awaitingFitMeasurement ? nothing : renderCategoryBands(bands, categoryBounds,
      this.descriptionId, plotX, plotW, plotY, plotH, stripHeight, tickSize, this.effectiveLocale,
      this.chartSync.enabled ? (event, start, end) => this.hoverBand(event, start, end) : undefined);
    const missingLayers = awaitingFitMeasurement ? nothing : [...recordSample.missing].map(index => {
      const [left, right] = categoryBounds(index, index);
      return this.renderCategoryGap(index, left, right, plotY, plotH);
    });
    const zoomable = this.zoomable && !awaitingFitMeasurement && this.preparedModel?.kind !== 'series';
    this.zoomHitRows = zoomable ? recordSample.rowIndexes.map(index => [index, categoryLabelX(index)] as const) : [];
    this.zoomPlot = { x: plotX, y: plotY, width: plotW, height: plotH };
    const pending = zoomable ? this.pendingZoom : null;
    const zoomSelection = pending ? (() => {
      const [left, right] = categoryBounds(Math.min(pending.anchor, pending.focus), Math.max(pending.anchor, pending.focus));
      return svg`<rect part="zoom-selection" aria-hidden="true" x=${left} y=${plotY}
        width=${Math.max(0, right - left)} height=${plotH}></rect>`;
    })() : nothing;
    return { width: w, content: svg`
          ${bandLayers}
          ${missingLayers}
          ${grid}
          ${xGrid}
          ${categoryLabels}
          ${!awaitingFitMeasurement && showX ? this.renderCalendarTicks(plotX, plotW, plotY + plotH + tickOffset) : nothing}
          ${marks}
          ${annotations}
          ${zoomSelection}
          ${!awaitingFitMeasurement && showY && this.yLabel
            ? svg`<text
                part="axis-title"
                aria-label=${this.yLabel}
                data-title-extent=${plotH}
                x=${rtl ? w - 12 : 12}
                y=${plotY + plotH / 2}
                text-anchor="middle"
                transform="rotate(${rtl ? 90 : -90}, ${rtl ? w - 12 : 12}, ${plotY + plotH / 2})"
              >${this.yLabel}</text>`
            : nothing}
          ${!awaitingFitMeasurement && showX && this.xLabel
            ? svg`<text part="axis-title" aria-label=${this.xLabel} data-title-extent=${plotW} x=${plotX + plotW / 2} y=${plotY + plotH + padBottom - Math.max(2, titleSize * 0.35)} text-anchor="middle">${this.xLabel}</text>`
            : nothing}
    ` };
  }

  private renderChart(): TemplateResult {
    const direction: ChartTextDirection = this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr';
    const recordSample = this.recordSample();
    const awaitingFitMeasurement = this.awaitingFitMeasurement();
    const h = finiteRange(this.plotHeight || 200, 200, 0, MAX_SCROLL_CONTENT_WIDTH);
    const measuredWidth = finiteRange(
      this.plotWidth || 400,
      400,
      0,
      MAX_SCROLL_CONTENT_WIDTH,
    );
    const plot = this.polar
      ? { width: measuredWidth, content: awaitingFitMeasurement ? nothing : this.renderPolarPlot(measuredWidth, h) }
      : this.renderCartesianPlot(measuredWidth, h, awaitingFitMeasurement);
    // A blank series label never reaches the name.
    const datasetLabels = recordSample.seriesIndexes
      .filter((datasetIndex) => !this.boundOnly(datasetIndex))
      .map((datasetIndex) => normalizeLabel(this.displayDatasets[datasetIndex]!.label))
      .filter((label): label is string => label !== undefined);
    const chartLabel =
      this.hostAccessibleLabel === '' ? '' : normalizeLabel(this.hostAccessibleLabel) ??
      (normalizeLabel(this.label) ||
        (datasetLabels.length
          ? getListFormat(this.effectiveLocale, { type: 'conjunction' }).format(datasetLabels)
          : '') ||
        this.localize('chart'));
    const marksForA11y = this.interactiveMarks();
    const showTableTotals = this.effectiveType === 'bar' && this.stacked && this.tableTotals;
    const dataTruncation = this.dataTruncationMessage();
    const inputLimit = this.inputLimitMessage();
    const hasCustomDataTable = this.hasCustomDataTable();
    const tableSample = hasCustomDataTable ? undefined : this.tableSample();
    const description = this.preparedDescription();
    const zoomEnabled = this.zoomable && this.zoomSupported;
    const resettable = (this.zoomable || this.withOverview) && this.zoomSupported && this.zoomResettable;
    const overview = this.polar ? nothing : this.renderOverview(this.recordCount(), this.zoomPlot.x, this.zoomPlot.width);
    // The data alternative follows the window, so it says which window it lists.
    const zoomRange = this.zoomWindow();

    return html`
      <div
        part="base"
        data-legend-position=${this.withLegend
          ? chartChromeLegendPlacement(this.legendPosition)
          : nothing}
        ?data-table-toggle=${this.dataTableToggle}
        ?data-overview=${overview !== nothing}
        ?data-zoom-chrome=${(this.zoomable || this.withOverview) && this.zoomSupported}
        @keydown=${this.onZoomKeyDown}
      >
        <svg
          @pointerdown=${zoomEnabled ? this.onZoomPointerDown : nothing}
          @pointermove=${this.comparisonBounds ? this.comparisonPointer : zoomEnabled ? this.onZoomPointerMove : nothing}
          @pointerup=${zoomEnabled ? this.onZoomPointerUp : nothing}
          @pointercancel=${zoomEnabled ? this.onZoomPointerCancel : nothing}
          @click=${zoomEnabled ? this.onZoomClickCaptureListener : nothing}
          @dblclick=${zoomEnabled ? this.onZoomDoubleClick : nothing}
          @pointerleave=${this.comparisonBounds ? () => this.showTimeReading() : nothing}
          @focusout=${this.comparisonBounds ? () => this.showTimeReading() : nothing}
          ?data-zoomable=${zoomEnabled}
          ?data-forced-colors=${this.forcedColors()}
          viewBox="0 0 ${plot.width} ${h}"
          style=${styleMap(!this.polar && this.layout === 'scroll' ? { 'inline-size': `${plot.width}px` } : {})}
          role="group"
          aria-label=${chartLabel}
          aria-describedby=${description ? this.descriptionId : nothing}
          tabindex=${!awaitingFitMeasurement && marksForA11y.length ? '-1' : '0'}
        >
          ${this.renderForcedColorPatterns()}
          ${plot.content}
        </svg>
        ${overview}
        ${resettable ? html`<button part="reset-zoom-button" type="button" @click=${() => this.resetZoom()}><span>${this.localize('resetZoom')}</span></button>` : nothing}
        ${this.comparisonBounds && !this.withoutTooltip ? html`<output part="time-readout" aria-live="off" id=${this.comparisonOutputId}></output>` : nothing}
        <lr-live-region part="live-region"></lr-live-region>
        ${description
          ? html`<p part="description" id=${this.descriptionId} class="sr-only">${description}</p>`
          : nothing}
        ${this.preparedPending ? html`<p part="description">${this.localize('loading')}</p>` : nothing}
        ${this.preparedRequestFailed ? html`<p part="description error">${this.localize('chartPreparedUnavailable')}</p>` : nothing}
        ${inputLimit || dataTruncation ? html`<div class="notices">
          ${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}
          ${dataTruncation ? html`<p part="data-truncation" ?data-hint=${this.zoomSamplingHint()}>${dataTruncation}</p>` : nothing}
        </div>` : nothing}
        ${this.dataTableToggle
          ? html`<button
              part="data-table-toggle"
              type="button"
              aria-expanded=${this.dataTableVisible ? 'true' : 'false'}
              aria-controls=${this.dataTableId}
              @click=${() => this.toggleDataTable()}
            >
              ${this.localize('chartData')}
            </button>`
          : nothing}
        <div
          id=${this.dataTableId}
          part="data-table"
          ?data-visually-hidden=${!this.dataTableVisible}
        >
          <slot name="data-table" @slotchange=${() => this.requestUpdate()}></slot>
          ${zoomRange && !hasCustomDataTable ? html`<p part="zoom-range" class=${this.dataTableVisible ? nothing : 'sr-only'}
            >${this.zoomRangeText(zoomRange.start, zoomRange.end)}</p>` : nothing}
          ${hasCustomDataTable ? nothing : this.preparedModel?.kind !== 'series' &&
              (this.polar || tableSample!.missing.size > 0 || this.displayDatasets.length > 1 || this.displayDatasets.some(series => this.displaysGaps(series)))
          ? html`<table part="table" class=${this.dataTableVisible ? nothing : 'sr-only'}>
              <caption>${this.localize('chartData')}</caption>
              <thead>
                <tr>
                  <th scope="col">${this.localize('chartCategory')}</th>
                  ${tableSample!.seriesIndexes.map((datasetIndex) => {
                    const series = this.displayDatasets[datasetIndex]!;
                    return html`<th scope="col">${isolateHtml(
                      normalizeLabel(series.label) ?? this.localize('chartSeriesLabel'),
                      direction,
                    )}</th>`;
                  })}
                  ${showTableTotals ? html`<th scope="col">${this.localize('chartTotal')}</th>` : nothing}
                </tr>
              </thead>
              <tbody>
                ${this.renderDataTableRows()}
              </tbody>
            </table>`
          : html`<ul
              part="data-list"
              class=${this.dataTableVisible ? nothing : 'sr-only'}
              aria-label=${this.localize('chartData')}
            >
              ${this.dataListItems(this.listedMarks())}
            </ul>`}
        </div>
        ${this.withLegend
          ? html`<div part="legend" role="group" aria-label=${this.localize('chartLegend')}>
              ${this.polar ? this.renderSliceLegend(marksForA11y) : recordSample.legendIndexes.filter(i => !this.boundOnly(i)).map(
                (i) => {
                  const s = this.displayDatasets[i]!;
                  const visible = !this.seriesVisibility().hidden.has(i);
                  return html`
                  <button type="button" part=${visible ? 'legend-item' : 'legend-item legend-item-hidden'}
                    aria-pressed=${String(visible)} @click=${() => this.toggleDataset(i)}>
                    <span
                      part="legend-swatch" aria-hidden="true"
                      data-encoding=${this.legendEncoding(i)}
                      style=${styleMap({ backgroundColor: this.colorFor(i, s) })}
                    ></span>
                    ${normalizeLabel(s.label) ?? this.localize('chartSeriesLabel')}${this.formatter || this.legendText
                      ? html`<span part="legend-text">${isolateHtml(callerFormatterText(this.formatter, {
                          // The total covers the whole series, not the width-thinned mark sample,
                          // so it neither undercounts nor changes on resize.
                          value: s.data.reduce<number>(
                            (sum, value) => typeof value === 'number' && Number.isFinite(value)
                              ? finiteAdd(sum, value)
                              : sum,
                            0,
                          ),
                          surface: 'legend',
                          datasetIndex: i,
                          seriesLabel: s.label,
                          axis: 'y',
                        }) ?? callerFormatterText(this.legendText, s.label, i), direction)}</span>`
                      : nothing}
                  </button>
                `;
                },
              )}
            </div>`
          : nothing}
      </div>
    `;
  }
}

function formatTick(v: number, locale: string): string {
  // Avoid float noise (e.g. 0.30000000000000004) from the niceStep() math
  // above without hardcoding a fixed decimal count that'd butcher large ints.
  if (Number.isFinite(v) && v !== 0 && Math.abs(v) < 5e-7) {
    // A tiny nonzero tick would round to "0" at six fraction digits; keep its significant digits.
    return formatChartValue(v, locale, undefined, 6);
  }
  return getNumberFormat(locale, { maximumFractionDigits: 6 }).format(Number(v.toFixed(6)));
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-lite-chart': LyraLiteChart;
  }
}
