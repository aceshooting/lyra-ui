import { isSafeNonArrayObject as isChartRecord } from '../../../internal/object-guards.js';
import { canonicalChartSeries, canonicalSeriesData, canonicalSeriesLower, canonicalSeriesPoints, chartRecordValue, projectChartStrings, projectChartPointRadii } from './chart-input-projection.js';
import { hostWindow } from './chart-surface-shared.js';
import { normalizeChartGrid } from './chart-axis-options.js';
import { CHART_FIT_AXES_KEY } from './chart-axis-fit.js';
import { sampledBandBreaks, CHART_BAND_BREAK_KEY, CHART_BAND_LOWER_KEY, CHART_BAND_OPACITY_KEY } from './chart-band.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import {
  FALLBACK_TICK_COLOR,
  FALLBACK_TOOLTIP_BG,
  type ChartThemeColors as ThemeColors,
} from './chart-colors.js';
import type { ChartTokenCache } from './chart-token-cache.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { createForcedColorPattern, forcedColorEncoding, forcedColorsActive } from './chart-forced-colors.js';
import { isolateCanvasLabel, isolateCanvasText, isolateScaleTickLabels, type ChartTextDirection } from './chart-bidi.js';
import type { LyraChartAnnotation, LyraChartDatasetConfiguration, LyraChartIndexAxis, LyraChartPoint, LyraChartSeries } from './chart-types.js';
import type { ChartHost, LyraChartFormatterAxis } from './chart-host.js';
import { type ChartModel, type EffectiveChartType, normalizedChartPoint, chartDatasetAxis } from './chart-model.js';
import type { ChartText } from './chart-text.js';

/** Dataset types Chart.js renders through its `ArcElement` (`elements.arc.*`). */
function isArcDatasetType(datasetType: string): boolean {
  return datasetType === 'pie' || datasetType === 'doughnut' || datasetType === 'polarArea';
}

/** Dataset types Chart.js renders through its `PointElement` (`elements.point.*`), i.e. every
 *  controller that plots discrete markers. */
function isPointDatasetType(datasetType: string): boolean {
  return (
    datasetType === 'line' ||
    datasetType === 'radar' ||
    datasetType === 'scatter' ||
    datasetType === 'bubble'
  );
}

interface ChartStyleOptions {
  borderColors: string[];
  fillColors: string[];
  authoredFillColors: boolean[];
  borderRadius: number;
  borderWidth: number;
  gridBorderWidth: number;
  lineBorderWidth: number;
  pointRadius: number;
  forcedColors: boolean;
}

type BrowserWindow = Window & typeof globalThis;

function nonNegativeFinite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** Resolve theme tokens and build Chart.js datasets, annotations and axes. */
export class ChartPaint {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    readonly canvasTokens: ChartTokenCache,
    private readonly controls: {
      binColors(): readonly string[] | undefined;
      decorate(dataset: LyraChartDatasetConfiguration, type: string, forced: boolean): LyraChartDatasetConfiguration;
      palette(): string[];
      hideRadialLabels(): boolean;
      scaleBounds(): { min?: number; max?: number };
    },
  ) {}

  seriesPalette(): string[] { return this.controls.palette(); }

  hasExplicitScaleBounds(): boolean {
    const bounds = this.controls.scaleBounds();
    return bounds.min !== undefined || bounds.max !== undefined;
  }

  get ownerWindow(): BrowserWindow | undefined {
    return hostWindow(this.host);
  }

  computedStyle(element: Element = this.host): CSSStyleDeclaration {
    const view = this.ownerWindow;
    return view
      ? view.getComputedStyle(element)
      : 'style' in element
        ? (element as HTMLElement).style
        : this.host.style;
  }

  seriesToDataset(
    s: LyraChartSeries,
    index: number,
    palette: string[],
    effectiveType: EffectiveChartType,
    chartStyle: ChartStyleOptions = this.chartStyleOptions(palette),
    rowIndexes?: readonly number[]
  ): LyraChartDatasetConfiguration {
    const series = canonicalChartSeries(s);
    if (!series) return { label: '', data: [] };
    // Outside cartesian line and bar plots, only the upper bounds render.
    const bandLower = series.type === 'band' && (effectiveType === 'line' || effectiveType === 'bar' || (effectiveType === 'scatter' && series.bandPoints))
      ? canonicalSeriesLower(series) : undefined;
    const points = canonicalSeriesPoints(series);
    const values = points ?? canonicalSeriesData(series);
    const normalize: (value: unknown) => number | LyraChartPoint | null = points
      ? normalizedChartPoint
      : (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
    // Summaries and exports retain full values regardless of visual sampling.
    const normalizedData = rowIndexes
      ? rowIndexes.map((rowIndex) => normalize(values[rowIndex]))
      : values.map(normalize);
    const borderFallback =
      chartStyle.borderColors[index % chartStyle.borderColors.length] ??
      palette[index % palette.length];
    const fillFallback =
      chartStyle.fillColors[index % chartStyle.fillColors.length] ??
      palette[index % palette.length];
    const sourceColors = this.controls.binColors() ?? projectChartStrings(series.color);
    const authoredColors = sourceColors?.length && rowIndexes
      ? rowIndexes.map((rowIndex) => sourceColors[rowIndex % sourceColors.length]!)
      : typeof series.color === 'string'
        ? series.color
        : sourceColors;
    const colors = typeof authoredColors === 'string'
      ? [this.canvasTokens.resolve(authoredColors, borderFallback ?? 'transparent'),]
      : authoredColors
        ? this.canvasTokens.resolveMany(authoredColors, borderFallback ?? 'transparent')
        : undefined;
    const sliceChart =
      effectiveType === 'pie' || effectiveType === 'doughnut' || effectiveType === 'polarArea';
    const sliceFillColors =
      sliceChart && chartStyle.fillColors.length
        ? normalizedData.map(
            (_, itemIndex) => {
              const sourceIndex = rowIndexes?.[itemIndex] ?? itemIndex;
              return chartStyle.fillColors[sourceIndex % chartStyle.fillColors.length]!;
            }
          )
        : undefined;
    const sliceBorderColors =
      sliceChart && chartStyle.borderColors.length
        ? normalizedData.map(
            (_, itemIndex) => {
              const sourceIndex = rowIndexes?.[itemIndex] ?? itemIndex;
              return chartStyle.borderColors[sourceIndex % chartStyle.borderColors.length]!;
            }
          )
        : undefined;
    const fill = bandLower ? false : series.fill ?? this.host.area;
    const backgroundColor = colors ?? sliceFillColors ?? fillFallback;
    const seriesType = series.type === 'band' ? undefined : series.type;
    const datasetType = bandLower ? 'line' : seriesType ?? effectiveType;
    const connectedStroke = datasetType === 'line' || datasetType === 'radar';
    const authoredSegmentColors =
      series.segmentColors?.length && rowIndexes
      ? rowIndexes.map((rowIndex) => series.segmentColors![rowIndex % series.segmentColors!.length]!)
      : series.segmentColors;
    const segmentColors = authoredSegmentColors
      ? this.canvasTokens.resolveMany(
          authoredSegmentColors,
          colors?.[0] ?? borderFallback ?? 'transparent'
        )
      : undefined;
    const authoredPointColors =
      series.pointColors?.length && rowIndexes
      ? rowIndexes.map((rowIndex) => series.pointColors![rowIndex % series.pointColors!.length]!)
      : series.pointColors;
    const backgroundColors = projectChartStrings(backgroundColor);
    const backgroundColorValue = typeof backgroundColor === 'string' ? backgroundColor : undefined;
    const resolvedBackgroundColor =
      connectedStroke &&
      fill &&
      (colors || !chartStyle.authoredFillColors[index % chartStyle.authoredFillColors.length])
        ? backgroundColors
          ? backgroundColors.map((color) => this.canvasTokens.translucent(color))
          : backgroundColorValue
            ? this.canvasTokens.translucent(backgroundColorValue)
            : backgroundColorValue
        : backgroundColor;
    const encoding = forcedColorEncoding(index);
    const resolvedBackgroundColors = projectChartStrings(resolvedBackgroundColor);
    const resolvedBackgroundColorValue =
      typeof resolvedBackgroundColor === 'string' ? resolvedBackgroundColor : undefined;
    const encodedBackgroundColor = chartStyle.forcedColors
      ? resolvedBackgroundColors
          ? resolvedBackgroundColors.map((color, itemIndex) =>
            this.forcedColorPattern(sliceChart ? itemIndex : index, color)
          )
        : resolvedBackgroundColorValue
          ? this.forcedColorPattern(index, resolvedBackgroundColorValue)
          : resolvedBackgroundColorValue
      : resolvedBackgroundColor;
    const pointRadii = projectChartPointRadii(series.pointRadius);
    return this.controls.decorate({
      label: series.label,
      data: series.bandPoints && bandLower ? normalizedData.map(point => point ?? { x: null, y: null }) : normalizedData,
      // Only mixed series override config.type. A default here could pair cartesian data with radial scales.
      type: bandLower ? (effectiveType === 'line' ? undefined : 'line') : seriesType,
      fill,
      ...(series.borderRadius !== undefined
        ? { borderRadius: series.borderRadius }
        : datasetType === 'bar' && this.#hasConfiguredBarOption('borderRadius')
          ? {}
          : { borderRadius: chartStyle.borderRadius }),
      ...(datasetType === 'bar' && typeof series.maxBarThickness === 'number' && Number.isFinite(series.maxBarThickness) && series.maxBarThickness > 0
        ? { maxBarThickness: series.maxBarThickness }
        : {}),
      ...(
        (datasetType === 'bar' && !Number.isFinite(series.width) && this.#hasConfiguredBarOption('borderWidth')) ||
        (isArcDatasetType(datasetType) && this.#hasConfiguredElementOption(datasetType, 'arc', 'borderWidth'))
          ? {} : { borderWidth: nonNegativeFinite(
            series.width,
            // Radar's connected polygon uses the line stroke weight.
            connectedStroke ? chartStyle.lineBorderWidth : chartStyle.borderWidth
          ) }),
      borderDash: Array.isArray(series.dash) ? [...series.dash as readonly number[]] : series.dash ? [4, 4] : chartStyle.forcedColors ? [...encoding.dash] : undefined,
      pointStyle: chartStyle.forcedColors ? encoding.pointStyle : undefined,
      backgroundColor: encodedBackgroundColor,
      borderColor: (sourceColors?.length && !connectedStroke ? colors : colors?.[0]) ?? sliceBorderColors ?? borderFallback,
      // Connected strokes keep the series' first color; their point borders remain indexable.
      ...(connectedStroke && sourceColors?.length
        ? { pointBorderColor: colors }
        : {}),
      pointBackgroundColor: authoredPointColors
        ? this.canvasTokens.resolveMany(
            authoredPointColors,
            colors?.[0] ?? borderFallback ?? 'transparent'
          )
        : undefined,
      ...(isPointDatasetType(datasetType) && this.#hasConfiguredElementOption(datasetType, 'point', 'radius')
        ? {}
        : { pointRadius: pointRadii
            ? (rowIndexes
                ? rowIndexes.map((rowIndex) => pointRadii[rowIndex])
                : pointRadii
              ).map((radius) => nonNegativeFinite(radius, chartStyle.pointRadius))
            : nonNegativeFinite(series.pointRadius, chartStyle.pointRadius) }),
      // Chart.js distinguishes an empty segment object from an absent key.
      ...(segmentColors?.length
        ? {
            segment: {
              borderColor: (ctx: { p0DataIndex: number }) =>
                segmentColors[ctx.p0DataIndex % segmentColors.length],
            },
          }
        : {}),
      yAxisID: series.axis === 'y2' ? 'y2' : 'y',
      ...(series.fitAxes === false ? { [CHART_FIT_AXES_KEY]: false } : {}),
      // Omit absent stacks to keep Chart.js's ungrouped default.
      ...(series.stack !== undefined ? { stack: series.stack } : {}),
      ...(bandLower ? this.#bandDatasetOptions(series, index, bandLower, encodedBackgroundColor, rowIndexes) : {}),
    }, datasetType, chartStyle.forcedColors);
  }

  #bandDatasetOptions(
    series: LyraChartSeries,
    index: number,
    lower: readonly (number | null)[],
    background: unknown,
    rowIndexes?: readonly number[],
  ): Record<string, unknown> {
    return {
      // The plugin paints the band. Keep upper-edge hover targets for tooltips.
      showLine: false,
      pointRadius: 0,
      backgroundColor: Array.isArray(background) ? background[0] : background,
      // Bands never accumulate into line stacks, whatever `stack` says. The NUL keeps the name apart from authored ones.
      stack: `\0lr-band-${index}`,
      ...(rowIndexes ? { [CHART_BAND_BREAK_KEY]: sampledBandBreaks(lower, rowIndexes) } : {}),
      [CHART_BAND_LOWER_KEY]: rowIndexes ? rowIndexes.map(row => lower[row] ?? null) : lower,
      ...(series.bandOpacity !== undefined ? { [CHART_BAND_OPACITY_KEY]: series.bandOpacity } : {}),
    };
  }

  // Respect scriptable and indexable element defaults before applying theme defaults.
  #hasConfiguredElementOption(datasetTypeKey: string, elementKey: string, option: string): boolean {
    const read = (value: unknown, key: string): unknown => {
      if (!isChartRecord(value)) return undefined;
      const descriptor = chartRecordValue(value, key);
      return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined : descriptor.value;
    };
    const options = this.model.view.config()?.options;
    const dataset = read(read(options, 'datasets'), datasetTypeKey);
    const scopes = [
      dataset,
      read(read(dataset, 'elements'), elementKey),
      read(read(options, 'elements'), elementKey),
      options,
    ];
    const prefixed = `${elementKey}${option[0]!.toUpperCase()}${option.slice(1)}`;
    return scopes.some(scope => read(scope, prefixed) !== undefined || read(scope, option) !== undefined);
  }

  #hasConfiguredBarOption(option: 'borderWidth' | 'borderRadius'): boolean {
    return this.#hasConfiguredElementOption('bar', 'bar', option);
  }

  /** Canvas cannot resolve CSS variables. Resolve current chart colors for each draw. */
  themeColors(): ThemeColors { return this.canvasTokens.themeColors(true); }

  styleNumber(name: string, fallbackToken: string, fallback: number): number {
    return this.canvasTokens.styleNumber(name, fallbackToken, fallback);
  }

  // Preserve Chart.js's radial point label size unless explicitly overridden.
  #explicitTickFontSize(): number | undefined {
    const resolved = this.styleNumber('--lr-chart-tick-font-size', '--lr-chart-tick-font-size', NaN);
    return Number.isNaN(resolved) ? undefined : resolved;
  }

  /**
   * Builds a small deterministic CanvasPattern for the category index, using the family-wide
   * encoding table in `chart-forced-colors.ts` so `<lr-box-plot>` and `<lr-lite-chart>` texture
   * their own series identically.
   */
  forcedColorPattern(index: number, background: string): CanvasPattern | string {
    if (!this.ownerWindow) return background;
    const surface = this.canvasTokens.styleColor('--lr-color-surface', FALLBACK_TOOLTIP_BG);
    // Reuse a tile per encoding and color within a draw.
    const key = `${forcedColorEncoding(index).name}\n${background}\n${surface}`;
    let pattern = this.forcedColorPatterns.get(key);
    if (!pattern) {
      pattern = createForcedColorPattern(this.host.ownerDocument, index, background, surface);
      this.forcedColorPatterns.set(key, pattern);
    }
    return pattern;
  }

  forcedColorPatterns = new Map<string, CanvasPattern | string>();

  /** `palette` with the `--fill-color-N` or `--border-color-N` overrides of the plotted series. */
  seriesHookColors(hook: '--fill-color' | '--border-color', palette: string[]): string[] {
    const computed = this.computedStyle();
    const raw = Array.from({ length: Math.min(6, palette.length) }, (_, index) => computed.getPropertyValue(`${hook}-${index + 1}`).trim());
    return palette.map((fallback, index) =>
      index < 6 ? this.canvasTokens.resolveProperty(`${hook}-${index + 1}`, raw[index]!, fallback) : fallback);
  }

  chartStyleOptions(palette: string[]): ChartStyleOptions {
    const computed = this.computedStyle();
    const rawBorders: string[] = [];
    const rawFills: string[] = [];
    for (let index = 0; index < 6; index++) {
      rawBorders.push(computed.getPropertyValue(`--border-color-${index + 1}`).trim());
      rawFills.push(computed.getPropertyValue(`--fill-color-${index + 1}`).trim());
    }
    const rawBorderRadius = computed.getPropertyValue('--border-radius').trim() || computed.getPropertyValue('--lr-radius').trim();
    const rawBorderWidth = computed.getPropertyValue('--border-width').trim() || computed.getPropertyValue('--lr-border-width-thin').trim();
    const rawGridBorderWidth = computed.getPropertyValue('--grid-border-width').trim() || computed.getPropertyValue('--lr-border-width-thin').trim();
    const rawLineBorderWidth = computed.getPropertyValue('--line-border-width').trim() || computed.getPropertyValue('--lr-border-width-medium').trim();
    const rawPointRadius = computed.getPropertyValue('--point-radius').trim() || computed.getPropertyValue('--lr-space-2xs').trim();

    const authoredFillColors = palette.map((_, index) => index < 6 && !!rawFills[index]);
    const borderColors = palette.map((fallback, index) =>
      index < 6 ? this.canvasTokens.resolveProperty(`--border-color-${index + 1}`, rawBorders[index]!, fallback) : fallback
    );
    const fillColors = palette.map((fallback, index) =>
      index < 6 ? this.canvasTokens.resolveProperty(`--fill-color-${index + 1}`, rawFills[index]!, fallback) : fallback
    );
    return {
      borderColors,
      fillColors,
      authoredFillColors,
      borderRadius: this.canvasTokens.resolveNumberValue('--border-radius', '--lr-radius', rawBorderRadius, 6),
      borderWidth: this.canvasTokens.resolveNumberValue('--border-width', '--lr-border-width-thin', rawBorderWidth, 1),
      gridBorderWidth: this.canvasTokens.resolveNumberValue('--grid-border-width', '--lr-border-width-thin', rawGridBorderWidth, 1),
      lineBorderWidth: this.canvasTokens.resolveNumberValue('--line-border-width', '--lr-border-width-medium', rawLineBorderWidth, 2),
      pointRadius: this.canvasTokens.resolveNumberValue('--point-radius', '--lr-space-2xs', rawPointRadius, 4),
      forcedColors: forcedColorsActive(this.ownerWindow),
    };
  }

  /** Whether this chart wants the optional `chartjs-plugin-datalabels` peer loaded — either to draw
   *  per-point data labels or per-stack totals. */
  get needsDataLabels(): boolean {
    return this.host.dataLabels || this.host.stackTotals;
  }

  get needsAnnotations(): boolean {
    return this.normalizedAnnotations().length > 0;
  }

  /** Keep finite single values and ranges, normalizing reversed endpoints. */
  normalizedAnnotations(): readonly LyraChartAnnotation[] {
    return this.model.canonicalAnnotations();
  }

  // Resolve CSS colors first because canvas ignores unparseable colors.
  #annotationColor(tone: LyraVariant | undefined, rawTokens: ReadonlyMap<string, string>): string {
    const token = `--lr-color-${tone ?? 'neutral'}`;
    return this.canvasTokens.resolveProperty(token, rawTokens.get(token)!, FALLBACK_TICK_COLOR);
  }

  /**
   * The `chartjs-plugin-annotation` options for this chart, keyed by a stable synthetic id.
   * A single `value` becomes a `line` on that axis's scale; a `from`/`to` pair becomes a `box`
   * bounded on that axis and unbounded on the other.
   */
  annotationOptions(tick: string): Record<string, unknown> {
    const entries: Record<string, unknown> = {};
    const annotations = this.normalizedAnnotations();
    const direction: ChartTextDirection = this.model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const forcedColors = forcedColorsActive(this.ownerWindow);
    const computed = this.computedStyle();
    const rawSurface = forcedColors ? '' : computed.getPropertyValue('--lr-color-surface').trim();
    const rawTokens = new Map<string, string>();
    for (const entry of annotations) {
      const token = `--lr-color-${entry.tone ?? 'neutral'}`;
      if (!rawTokens.has(token)) rawTokens.set(token, computed.getPropertyValue(token).trim());
    }
    const ink = forcedColors ? this.canvasTokens.resolve('CanvasText', tick) : tick;
    const surface = forcedColors
      ? this.canvasTokens.resolve('Canvas', FALLBACK_TOOLTIP_BG)
      : this.canvasTokens.resolveProperty('--lr-color-surface', rawSurface, FALLBACK_TOOLTIP_BG);
    annotations.forEach((entry, index) => {
      const axis = entry.axis === 'x' ? 'x' : 'y';
      const color = this.#annotationColor(entry.tone, rawTokens);
      // Center text because Chart.js anchors start at the left edge even in RTL.
      const label = entry.label
        ? {
            content: isolateCanvasText(entry.label, direction),
            display: true,
            color: ink,
            backgroundColor: 'transparent',
            textAlign: 'center',
            textStrokeColor: surface,
            textStrokeWidth: 3,
          }
        : undefined;
      if (typeof entry.value === 'number') {
        entries[`lr-annotation-${index}`] = {
          type: 'line',
          scaleID: axis,
          value: entry.value,
          borderColor: color,
          borderWidth: 2,
          ...(label ? { label } : {}),
        };
        return;
      }
      // Bound only this axis. Use an outline because forced colors can make fills opaque.
      const bounds =
        axis === 'y'
          ? { yMin: entry.from, yMax: entry.to }
          : { xMin: entry.from, xMax: entry.to };
      entries[`lr-annotation-${index}`] = {
        type: 'box',
        drawTime: 'beforeDatasetsDraw',
        ...bounds,
        backgroundColor: forcedColors ? 'transparent' : this.canvasTokens.translucent(color),
        borderColor: forcedColors ? ink : color,
        borderWidth: forcedColors ? 2 : 0,
        ...(forcedColors ? { borderDash: [4, 4] } : {}),
        ...(label ? { label: { ...label, drawTime: 'afterDatasetsDraw' } } : {}),
      };
    });
    return entries;
  }

  /**
   * Isolate each tick's first-strong direction before measuring and painting. Leave axis placement
   * unchanged.
   */
  tickLabelIsolation(direction: ChartTextDirection): Record<string, unknown> {
    return {
      afterTickToLabelConversion: (scale: { ticks?: unknown }) =>
        isolateScaleTickLabels(scale, direction),
    };
  }

  #tickOptions(
    theme: ThemeColors,
    kind: 'category' | 'value' = 'value',
    axis: LyraChartFormatterAxis = 'y',
  ): Record<string, unknown> {
    return {
      color: theme.tick,
      font: { size: theme.tickFontSize },
      ...((this.host.formatter || this.host.valueFormatter || (axis === 'y2' && this.host.y2ValueFormatter)) && kind === 'value'
        ? { callback: (value: unknown) => this.text.formatValue(value, 'tick', { axis }) }
        : {}),
    };
  }

  #valueScaleType(): 'linear' | 'logarithmic' {
    return this.host.scaleType === 'logarithmic' ? 'logarithmic' : 'linear';
  }

  // Logarithmic scales cannot include zero.
  #valueBeginAtZero(): boolean | undefined {
    return this.#valueScaleType() === 'logarithmic' ? undefined : !this.host.withoutZeroBaseline;
  }

  gridAxisVisible(axis: LyraChartIndexAxis): boolean {
    const grid = normalizeChartGrid(this.host.grid);
    return grid === 'both' || grid === axis;
  }

  axisVisible(axis: LyraChartIndexAxis): boolean {
    const axes = normalizeChartGrid(this.host.axes);
    return !this.model.compactPlot && (axes === 'both' || axes === axis);
  }

  /**
   * Choose the axis family from the effective type, then apply resolved canvas colors to labels, titles
   * and grid lines.
   */
  buildScales(
    effectiveType: EffectiveChartType,
    theme: ThemeColors,
    chartStyle: ChartStyleOptions
  ): Record<string, unknown> {
    const { host, model } = this;
    if (effectiveType === 'pie' || effectiveType === 'doughnut') return {};

    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    if (effectiveType === 'radar' || effectiveType === 'polarArea') {
      const explicitPointLabelFontSize = this.#explicitTickFontSize();
      const showLabelBackdrop = effectiveType === 'polarArea';
      const backdropColor = showLabelBackdrop
        ? chartStyle.forcedColors
          ? this.canvasTokens.resolve('Canvas', FALLBACK_TOOLTIP_BG)
          : this.canvasTokens.styleColor('--lr-color-surface', FALLBACK_TOOLTIP_BG)
        : undefined;
      return {
        r: {
          ...this.tickLabelIsolation(direction),
          beginAtZero: !host.withoutZeroBaseline,
          ...this.controls.scaleBounds(),
          // Paint ticks above wedges. Backdrops improve polar contrast but obscure radar markers.
          ticks: {
            ...this.#tickOptions(theme, 'value', 'r'),
            showLabelBackdrop,
            ...(showLabelBackdrop ? { backdropColor, backdropPadding: 2 } : {}),
            ...(this.controls.hideRadialLabels() ? { display: false } : {}),
            z: 1,
          },
          grid: {
            color: theme.grid,
            display: this.gridAxisVisible('y'),
            lineWidth: chartStyle.gridBorderWidth,
          },
          border: { width: chartStyle.gridBorderWidth },
          angleLines: {
            color: theme.grid,
            display: this.gridAxisVisible('x'),
            lineWidth: chartStyle.gridBorderWidth,
          },
          pointLabels: {
            color: theme.tick,
            callback: (label: unknown) => isolateCanvasLabel(label, direction),
            ...(explicitPointLabelFontSize !== undefined
              ? { font: { size: explicitPointLabelFontSize } }
              : {}),
          },
        },
      };
    }

    const hasY2 = model.effectiveData().datasets.some(
      (dataset) => chartDatasetAxis(dataset) === 'y2'
    );
    const rtl = model.view.direction() === 'rtl';
    // Stacking requires a shared categorical axis.
    const stackableType = effectiveType === 'bar' || effectiveType === 'line';
    const stackedX = stackableType && model.view.stacked('x');
    const stackedY = stackableType && model.view.stacked('y');
    const stackedY2 = stackableType && model.view.stacked('y2');
    const horizontalCategorical =
      (effectiveType === 'bar' || effectiveType === 'line') && model.effectiveIndexAxis() === 'y';
    const pointChart = (!model.prepared && !model.hasExplicitConfigDatasets() && effectiveType === 'line' && !horizontalCategorical && host.datasets.some(series => series.type === 'band' && series.bandPoints !== undefined)) || model.prepared?.kind === 'series' || effectiveType === 'scatter' || effectiveType === 'bubble';
    const xKind: 'category' | 'value' = pointChart || horizontalCategorical ? 'value' : 'category';
    const yKind: 'category' | 'value' = model.prepared?.kind === 'series' ? 'value' : horizontalCategorical ? 'category' : 'value';
    const valueAxis =
      horizontalCategorical ? 'x' : 'y';
    const bounds = this.controls.scaleBounds();
    const prepared = model.prepared;
    const fullBounds = (axis: 'xDomain' | 'yDomain') => {
      const domains = prepared?.kind === 'series' ? prepared.series.flatMap(series => series[axis] ? [series[axis]!] : []) : [];
      return domains.length ? { min: Math.min(...domains.map(domain => domain.min)), max: Math.max(...domains.map(domain => domain.max)) } : {};
    };
    const window = model.categoryWindow ? model.dataTableSample().window : undefined;
    const categoryBounds = (axis: 'x' | 'y') => window && model.zoomRangeAxis === axis ? { min: window.min, max: window.max } : {};
    return {
      x: {
        ...this.tickLabelIsolation(direction),
        display: this.axisVisible('x'),
        type: xKind === 'value' ? this.#valueScaleType() : 'category',
        beginAtZero: xKind === 'value' ? this.#valueBeginAtZero() : undefined,
        ...fullBounds('xDomain'),
        ...categoryBounds('x'),
        ...(valueAxis === 'x' ? bounds : {}),
        title: { display: !!host.xLabel, text: isolateCanvasLabel(host.xLabel, direction), color: theme.tick },
        ticks: this.#tickOptions(theme, xKind, 'x'),
        grid: {
          color: theme.grid,
          display: this.gridAxisVisible('x'),
          lineWidth: chartStyle.gridBorderWidth,
        },
        border: { width: chartStyle.gridBorderWidth },
        stacked: stackedX,
      },
      y: {
        ...this.tickLabelIsolation(direction),
        display: this.axisVisible('y'),
        type: yKind === 'value' ? this.#valueScaleType() : 'category',
        position: rtl ? 'right' : 'left',
        beginAtZero: yKind === 'value' ? this.#valueBeginAtZero() : undefined,
        ...fullBounds('yDomain'),
        ...categoryBounds('y'),
        ...(valueAxis === 'y' ? bounds : {}),
        title: { display: !!host.yLabel, text: isolateCanvasLabel(host.yLabel, direction), color: theme.tick },
        ticks: this.#tickOptions(theme, yKind, 'y'),
        grid: {
          color: theme.grid,
          display: this.gridAxisVisible('y'),
          lineWidth: chartStyle.gridBorderWidth,
        },
        border: { width: chartStyle.gridBorderWidth },
        stacked: stackedY,
      },
      ...(hasY2
        ? {
            y2: {
              ...this.tickLabelIsolation(direction),
              display: this.axisVisible('y'),
              type: this.#valueScaleType(),
              position: rtl ? 'left' : 'right',
              ...(valueAxis === 'y' ? bounds : {}),
              grid: {
                drawOnChartArea: false,
                color: theme.grid,
                display: this.gridAxisVisible('y'),
                lineWidth: chartStyle.gridBorderWidth,
              },
              border: { width: chartStyle.gridBorderWidth },
              title: { display: !!host.y2Label, text: isolateCanvasLabel(host.y2Label, direction), color: theme.tick, },
              ticks: this.#tickOptions(theme, 'value', 'y2'),
              stacked: stackedY2,
            },
          }
        : {}),
    };
  }
}
