export type { LyraSpatialBounds, LyraSpatialChartSource, LyraSpatialChartPoint, LyraSpatialChartSeries, LyraChartSpatialPointSelectDetail, LyraSpatialBinSelectDetail } from './chart.class.js';
export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail, LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from './chart.class.js';
export type { LyraScatterColorScale } from './scatter-color-scale.js';
import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { chartTypeConverter } from './chart-model.js';
import { LyraChart, type LyraChartConfiguration, type LyraChartDatasetConfiguration, type LyraChartFormatSurface, type LyraChartPlugin, type LyraChartPoint, type LyraChartType } from './chart.class.js';
import { canonicalSeriesPoints } from './chart-input-projection.js';
import { normalizeScatterColorScale, scatterColorDomain, scatterColorPosition, scatterColorSteps, type LyraScatterColorScale, type ScatterColorDomain } from './scatter-color-scale.js';
import { styles as scatterStyles } from './scatter-chart.styles.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { styleMap } from '../../../internal/style-map.js';
import { sampleLyraChartScale } from '../../../theme/chart-palette.js';
import type { LyraChartScale } from '../../../theme/options/charts.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import { styles as chartStyles } from './chart.styles.js';
import { bidiStyles } from './chart-bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartAnnotationsUnavailable, LYRA_DEFAULT_chartDataLabelsUnavailable, LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartMissingLibrary, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointLabel, LYRA_DEFAULT_chartPreparedSummaryZoom, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_chartSeriesNoData, LYRA_DEFAULT_chartSpatialDensityLegend, LYRA_DEFAULT_chartStackTotalsUnavailable, LYRA_DEFAULT_chartSummaryEmpty, LYRA_DEFAULT_chartSummaryWithData, LYRA_DEFAULT_chartValuePercentageLabel, LYRA_DEFAULT_chartZoomUnavailable, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartMarkSummary, LYRA_DEFAULT_scatterColorScale, LYRA_DEFAULT_scatterColorScaleRange, LYRA_DEFAULT_scatterPointPinned, LYRA_DEFAULT_scatterPointSelected } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Identity matched against `LyraChartPoint.id` by `selectedPoints` and `pinnedPoints`. */
export type LyraScatterPointId = string | number;

interface RingPoint {
  readonly x: number;
  readonly y: number;
  readonly skip?: boolean;
  readonly options?: { readonly radius?: number };
}

interface RingChart {
  readonly ctx: CanvasRenderingContext2D;
  readonly data: { readonly datasets: readonly { readonly data?: readonly unknown[] }[] };
  readonly chartArea?: { left: number; top: number; right: number; bottom: number };
  getDatasetMeta(index: number): { readonly data?: readonly RingPoint[] } | undefined;
  isDatasetVisible(index: number): boolean;
}

interface RingStyle {
  readonly selectedColor: string;
  readonly selectedWidth: number;
  readonly pinnedColor: string;
  readonly pinnedWidth: number;
  readonly offset: number;
}

const idSet = (value: unknown): ReadonlySet<LyraScatterPointId> =>
  new Set(Array.isArray(value)
    ? value.filter((id): id is LyraScatterPointId => typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id)))
    : []);

/**
 * `<lr-scatter-chart>` — `<lr-chart>` with a `"scatter"` default and the mirrored writable type. Feed
 * points via `LyraChartSeries.points`.
 *
 * Prepared-data compatibility follows the current writable type: line accepts series, bar
 * accepts series/categories, radial category types accept categories. Spatial types require
 * the spatial source route with bounded density and exact original point identity.
 *
 * Opt-in continuous color: set `color-scale` to `sequential` or `diverging` and give points a
 * numeric `colorValue`. Points are painted from the live `--lr-color-chart-sequential-1..3` or
 * `--lr-color-chart-diverging-1..3` tokens over an automatic or explicit (`color-min`/`color-max`)
 * domain, optionally quantised into `color-steps` classes, and a labelled color bar is rendered
 * below the plot. The value also reaches the tooltip, data table, keyboard announcement and CSV
 * export, formatted by `formatter` with `statistic: 'color'`. Points without a `colorValue` keep
 * their series color; the canvas keeps its forced-colors encoding in forced-colors mode. The scale
 * covers `datasets` points, not prepared or spatial sources.
 *
 * `selectedPoints` and `pinnedPoints` draw persistent rings (solid and dashed) around points whose
 * `id` matches, and the data table and keyboard announcement name each state.
 *
 * @customElement lr-scatter-chart
 *
 * @csspart color-legend - The color bar legend, exposed as one image named with its label and range.
 * @csspart color-legend-label - The visible `color-label` caption.
 * @csspart color-legend-bar - The ramp strip.
 * @csspart color-legend-step - One quantised class swatch inside the bar when `color-steps` is set.
 * @csspart color-legend-tick - The formatted minimum and maximum under the bar.
 * @csspart color-legend-ticks - The row holding the tick labels.
 *
 * @cssprop [--lr-scatter-chart-selected-ring-color=var(--lr-color-text)] - Solid ring around each selected point.
 * @cssprop [--lr-scatter-chart-selected-ring-width=var(--lr-border-width-medium)] - Selected ring stroke width.
 * @cssprop [--lr-scatter-chart-pinned-ring-color=var(--lr-color-brand)] - Dashed ring around each pinned point.
 * @cssprop [--lr-scatter-chart-pinned-ring-width=var(--lr-border-width-medium)] - Pinned ring stroke width.
 * @cssprop [--lr-scatter-chart-ring-offset=var(--lr-size-0-125rem)] - Gap between a point and its ring, and between two rings.
 * @cssprop [--lr-scatter-chart-color-legend-inline-size=var(--lr-size-12rem)] - Color bar length.
 * @cssprop [--lr-scatter-chart-color-legend-block-size=var(--lr-size-0-5rem)] - Color bar thickness.
 * @status stable
 * @since 4.0.0
 */
export class LyraScatterChart extends LyraChart {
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
    scatterColorScale: LYRA_DEFAULT_scatterColorScale,
    scatterColorScaleRange: LYRA_DEFAULT_scatterColorScaleRange,
    scatterPointPinned: LYRA_DEFAULT_scatterPointPinned,
    scatterPointSelected: LYRA_DEFAULT_scatterPointSelected,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  // Explicit, mirroring `LyraChart.styles`, plus the color bar and ring tokens.
  static override styles = [LyraElement.styles, chartTokens, chartSurfaceStyles, chartStyles, srOnly, bidiStyles, scatterStyles];

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    ...LyraChart.ownedCollectionProperties,
    'selectedPoints',
    'pinnedPoints',
  ]);

  /** Chart type. Defaults to `scatter`; a `type` attribute or property write changes it, and an unrecognized value falls back to `bar`. */
  @property({ converter: chartTypeConverter('scatter') })
  override type: LyraChartType = 'scatter';

  /**
   * Opt-in point-color ramp driven by each point's `colorValue`. `none` (default) keeps the
   * series colors; an unrecognized value behaves as `none`.
   */
  @property({ attribute: 'color-scale', converter: declaredDefaultConverter('none') }) colorScale: LyraScatterColorScale = 'none';

  /** Lower color-domain bound. Unset uses the smallest `colorValue`; values outside are clamped. */
  // numeric-guard-exempt: scatterColorDomain() ignores a non-finite bound or midpoint before use.
  @property({ attribute: 'color-min', converter: blankNumberConverter(null) }) colorMin: number | null = null;

  /** Upper color-domain bound. Unset uses the largest `colorValue`; values outside are clamped. */
  // numeric-guard-exempt: scatterColorDomain() ignores a non-finite bound or midpoint before use.
  @property({ attribute: 'color-max', converter: blankNumberConverter(null) }) colorMax: number | null = null;

  /** Diverging neutral value, clamped into the domain. Unset uses the domain centre. */
  // numeric-guard-exempt: scatterColorDomain() ignores a non-finite bound or midpoint before use.
  @property({ attribute: 'color-midpoint', converter: blankNumberConverter(null) }) colorMidpoint: number | null = null;

  /** Quantises the ramp into this many classes (2–32); `0` (default) keeps it continuous. */
  // numeric-guard-exempt: scatterColorSteps() maps a non-finite count to 0 and caps it at 32.
  @property({ attribute: 'color-steps', converter: blankNumberConverter(0) }) colorSteps = 0;

  /** Names the color variable in the color bar, tooltip, table and announcements. Omitted uses the
   *  localized name; an explicit empty string shows point values without a name, while the color bar
   *  keeps its localized accessible name. */
  @property({ attribute: 'color-label', converter: optionalStringConverter }) colorLabel: string | undefined;

  /** Point ids drawn with the solid selected ring. Matches `LyraChartPoint.id` exactly. */
  @property({ attribute: false }) selectedPoints: readonly LyraScatterPointId[] = [];

  /** Point ids drawn with the dashed pinned ring. Matches `LyraChartPoint.id` exactly. */
  @property({ attribute: false }) pinnedPoints: readonly LyraScatterPointId[] = [];

  #ringStyle?: RingStyle;
  readonly #ringPlugin = {
    id: 'lrScatterPointRings',
    beforeUpdate: () => { this.#ringStyle = undefined; },
    afterDatasetsDraw: (chart: RingChart) => this.drawRings(chart),
  };
  readonly #ringPlugins: readonly LyraChartPlugin[] = Object.freeze([this.#ringPlugin]);
  private domainMemo?: { readonly keys: readonly unknown[]; readonly value: ScatterColorDomain | undefined };
  #observedSlottedConfig?: LyraChartConfiguration;

  protected override normalizeEffectiveConfig(
    config: LyraChartConfiguration | undefined,
  ): LyraChartConfiguration | undefined {
    if (this.config === undefined) this.#observedSlottedConfig = config;
    return super.normalizeEffectiveConfig(config);
  }

  get #activeColorScale(): Exclude<LyraScatterColorScale, 'none'> | undefined {
    const scale = normalizeScatterColorScale(this.colorScale);
    return scale === 'none' ? undefined : scale;
  }

  private colorDomain(): ScatterColorDomain | undefined {
    if (!this.#activeColorScale || this.preparedDataInput() !== null) return undefined;
    const activeConfig = this.config ?? this.#observedSlottedConfig;
    const effectiveType = typeof activeConfig?.type === 'string' ? activeConfig.type : this.type;
    if (effectiveType !== 'scatter' && effectiveType !== 'bubble') return undefined;
    if (Array.isArray(activeConfig?.data?.datasets)) return undefined;
    const keys = [this.datasets, this.colorMin, this.colorMax, this.colorMidpoint];
    if (this.domainMemo?.keys.every((key, index) => Object.is(key, keys[index]))) return this.domainMemo.value;
    const datasets = this.datasets;
    function* values(): Generator<number> {
      for (const series of datasets) {
        for (const point of canonicalSeriesPoints(series) ?? []) {
          if (point?.colorValue !== undefined) yield point.colorValue;
        }
      }
    }
    const value = scatterColorDomain(values(), this.colorMin, this.colorMax, this.colorMidpoint);
    this.domainMemo = { keys, value };
    return value;
  }

  #formatColorValue(value: number, surface: LyraChartFormatSurface): string {
    return callerFormatterText(this.formatter, { value, surface, statistic: 'color' }) ??
      formatChartValue(value, this.effectiveLocale);
  }

  get #colorName(): string {
    // Removing the attribute leaves null.
    return this.colorLabel?.trim() ?? this.localize('scatterColorScale');
  }

  #selectedIdsMemo?: { source: readonly (string | number)[] | undefined; ids: ReadonlySet<string | number> };
  #pinnedIdsMemo?: { source: readonly (string | number)[] | undefined; ids: ReadonlySet<string | number> };

  get #selectedIdSet(): ReadonlySet<string | number> {
    if (this.#selectedIdsMemo?.source !== this.selectedPoints) {
      this.#selectedIdsMemo = { source: this.selectedPoints, ids: idSet(this.selectedPoints) };
    }
    return this.#selectedIdsMemo.ids;
  }

  get #pinnedIdSet(): ReadonlySet<string | number> {
    if (this.#pinnedIdsMemo?.source !== this.pinnedPoints) {
      this.#pinnedIdsMemo = { source: this.pinnedPoints, ids: idSet(this.pinnedPoints) };
    }
    return this.#pinnedIdsMemo.ids;
  }

  protected override get hasPointDetails(): boolean {
    return this.colorDomain() !== undefined || this.#selectedIdSet.size > 0 || this.#pinnedIdSet.size > 0;
  }

  protected override descriptionDependencies(): readonly unknown[] {
    return [
      this.colorScale,
      this.colorMin,
      this.colorMax,
      this.colorMidpoint,
      this.colorLabel,
      this.selectedPoints,
      this.pinnedPoints,
    ];
  }

  protected override pointDetailText(point: LyraChartPoint, surface: 'tooltip' | 'table' | 'spoken'): string | undefined {
    const parts: string[] = [];
    if (point.colorValue !== undefined && this.colorDomain()) {
      const value = this.#formatColorValue(point.colorValue, surface);
      const label = this.#colorName;
      parts.push(label ? this.localize('chartValueLabel', undefined, { label, value }) : value);
    }
    if (point.id !== undefined) {
      if (this.#selectedIdSet.has(point.id)) parts.push(this.localize('scatterPointSelected'));
      if (this.#pinnedIdSet.has(point.id)) parts.push(this.localize('scatterPointPinned'));
    }
    return parts.length ? parts.join(this.localize('chartSummarySeparator')) : undefined;
  }

  protected override decoratePointDataset(
    dataset: LyraChartDatasetConfiguration,
    datasetType: string,
    forcedColors: boolean,
  ): LyraChartDatasetConfiguration {
    const scale = this.#activeColorScale;
    const domain = this.colorDomain();
    if (!scale || !domain || forcedColors || (datasetType !== 'scatter' && datasetType !== 'bubble')) return dataset;
    const data = dataset.data ?? [];
    const valueAt = (index: number): number | undefined => (data[index] as LyraChartPoint | null | undefined)?.colorValue;
    if (!data.some((_entry, index) => valueAt(index) !== undefined)) return dataset;
    const fallbackFill = dataset.pointBackgroundColor ?? dataset.backgroundColor;
    const fallbackBorder = dataset.borderColor;
    const fallback = typeof fallbackBorder === 'string' ? fallbackBorder : 'transparent';
    const stops = [1, 2, 3].map((stop) => this.chartTokens.resolve(
      `var(--lr-color-chart-${scale}-${stop}, var(--lr-theme-color-chart-${scale}-${stop}))`,
      fallback,
    )) as unknown as LyraChartScale;
    const steps = this.colorSteps;
    const sampled = new Map<number, string>();
    const colorAt = (value: number): string => {
      const position = scatterColorPosition(value, domain, scale, steps);
      let color = sampled.get(position);
      if (color === undefined) {
        color = sampleLyraChartScale(this, stops, position);
        sampled.set(position, color);
      }
      return color;
    };
    const pick = (source: unknown, index: number): unknown =>
      Array.isArray(source) ? source[index % source.length] : source;
    const paint = (source: unknown) => data.map((_entry, index) => {
      const value = valueAt(index);
      return value === undefined ? pick(source, index) : colorAt(value);
    });
    return Object.assign({}, dataset, {
      pointBackgroundColor: paint(fallbackFill),
      pointBorderColor: paint(fallbackBorder),
    });
  }

  protected override ownChartPlugins(): readonly LyraChartPlugin[] {
    return this.#ringPlugins;
  }

  #resolveRingStyle(): RingStyle {
    const tokens = this.chartTokens;
    return this.#ringStyle ??= {
      selectedColor: tokens.styleColor('--_lr-scatter-selected-ring-color', 'CanvasText'),
      selectedWidth: tokens.styleNumber('--lr-scatter-chart-selected-ring-width', '--lr-border-width-medium', 2),
      pinnedColor: tokens.styleColor('--_lr-scatter-pinned-ring-color', 'Highlight'),
      pinnedWidth: tokens.styleNumber('--lr-scatter-chart-pinned-ring-width', '--lr-border-width-medium', 2),
      offset: tokens.styleNumber('--lr-scatter-chart-ring-offset', '--lr-size-0-125rem', 2),
    };
  }

  private drawRings(chart: RingChart): void {
    const selected = this.#selectedIdSet;
    const pinned = this.#pinnedIdSet;
    if (!selected.size && !pinned.size) return;
    const style = this.#resolveRingStyle();
    const ctx = chart.ctx;
    ctx.save();
    const area = chart.chartArea;
    if (area) {
      ctx.beginPath();
      ctx.rect(area.left, area.top, area.right - area.left, area.bottom - area.top);
      ctx.clip();
    }
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      if (!chart.isDatasetVisible(datasetIndex) || !Array.isArray(dataset.data)) return;
      const elements = chart.getDatasetMeta(datasetIndex)?.data;
      if (!Array.isArray(elements)) return;
      dataset.data.forEach((entry, index) => {
        if (entry === null || typeof entry !== 'object') return;
        const id = readOwnDataValue(entry, 'id');
        if (typeof id !== 'string' && !(typeof id === 'number' && Number.isFinite(id))) return;
        const isSelected = selected.has(id);
        const isPinned = pinned.has(id);
        const element = elements[index];
        if ((!isSelected && !isPinned) || !element || element.skip ||
          !Number.isFinite(element.x) || !Number.isFinite(element.y)) return;
        let edge = Math.max(0, element.options?.radius ?? 0) + style.offset;
        if (isSelected) {
          this.#strokeRing(ctx, element, edge + style.selectedWidth / 2, style.selectedColor, style.selectedWidth, []);
          edge += style.selectedWidth + style.offset;
        }
        if (isPinned) {
          const dash = Math.max(1, style.pinnedWidth);
          this.#strokeRing(ctx, element, edge + style.pinnedWidth / 2, style.pinnedColor, style.pinnedWidth, [dash * 2, dash * 1.5]);
        }
      });
    });
    ctx.restore();
  }

  #strokeRing(
    ctx: CanvasRenderingContext2D,
    center: RingPoint,
    radius: number,
    color: string,
    width: number,
    dash: number[],
  ): void {
    if (!(width > 0)) return;
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  protected override renderChartSupplement(): TemplateResult | typeof nothing {
    const scale = this.#activeColorScale;
    const domain = this.colorDomain();
    if (!scale || !domain) return nothing;
    const min = this.#formatColorValue(domain.min, 'legend');
    const max = this.#formatColorValue(domain.max, 'legend');
    const stop = (index: number) =>
      `var(--lr-color-chart-${scale}-${index}, var(--lr-theme-color-chart-${scale}-${index}))`;
    // The same sRGB interpolation the canvas paints, expressed in live tokens so a theme switch
    // repaints the bar without a re-render.
    const mix = (position: number): string => {
      const scaled = Math.min(2, Math.max(0, position * 2));
      const low = Math.min(1, Math.floor(scaled));
      const fraction = scaled - low;
      if (fraction === 0) return stop(low + 1);
      return `color-mix(in srgb, ${stop(low + 1)} ${Math.round((1 - fraction) * 10_000) / 100}%, ${stop(low + 2)})`;
    };
    const classes = scatterColorSteps(this.colorSteps);
    const middle = scale === 'diverging'
      ? Math.round(scatterColorPosition(domain.midpoint, domain, 'sequential') * 10_000) / 100
      : 50;
    const gradient = `linear-gradient(to ${this.effectiveDirection === 'rtl' ? 'left' : 'right'}, ${stop(1)}, ${stop(2)} ${middle}%, ${stop(3)})`;
    const label = this.colorLabel?.trim();
    return html`<div
      part="color-legend"
      role="img"
      aria-label=${this.localize('scatterColorScaleRange', undefined, { label: this.#colorName || this.localize('scatterColorScale'), min, max })}
    >
      ${label ? html`<span part="color-legend-label" class="bidi">${label}</span>` : nothing}
      <div part="color-legend-bar" style=${styleMap(classes ? {} : { backgroundImage: gradient })}>
        ${classes
          ? Array.from({ length: classes }, (_, index) => html`<span
              part="color-legend-step"
              style=${styleMap({ backgroundColor: mix(index / (classes - 1)) })}
            ></span>`)
          : nothing}
      </div>
      <div part="color-legend-ticks">
        <span part="color-legend-tick" class="bidi">${min}</span>
        <span part="color-legend-tick" class="bidi">${max}</span>
      </div>
    </div>`;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-scatter-chart': LyraScatterChart;
  }
}
