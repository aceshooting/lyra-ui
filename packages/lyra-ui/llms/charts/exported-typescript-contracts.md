## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-charts-chart-box-plot-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotPointDetail {
    datasetIndex: number;
    index: number;
    label: string | undefined;
    value: LyraBoxPlotSummary | null;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotSeries {
    readonly label: string;
    readonly data: readonly LyraBoxPlotSummary[];
    readonly color?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotSummary {
    readonly min: number;
    readonly q1: number;
    readonly median: number;
    readonly q3: number;
    readonly max: number;
  }`

- **`components-charts-chart-chart-colors-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `createSeriesColorScale(order: readonly string[], options: SeriesColorScaleOptions = {}): SeriesColorScale`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `SeriesColorScaleOptions {
    readonly maxNamed?: number | undefined;
    readonly otherColor?: string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `SeriesColorScale {
    readonly otherKey: string;
    readonly fold: (key: string) => string;
    readonly colorOf: (key: string) => string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `ChartThemeColors {
    grid: string;
    tick: string;
    legend: string;
    tooltipBg: string;
    tooltipText: string;
    tickFontSize: number;
  }`
  Axis tick-label font size in pixels, resolved from `--lr-chart-tick-font-size` (see that
  `@cssprop` on `<lr-chart>`/`<lr-box-plot>`/`<lr-lite-chart>`).
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `seriesPalette(element?: Element | null): string[]`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `translucentAreaColor(scope: Element, color: string): string`

- **`components-charts-chart-chart-core-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `ChartJsModule {
    Chart: ChartConstructorCapability;
    defaults: {
      plugins?: {
        legend?: {
          labels?: {
            generateLabels?: (chart: object) => unknown[];
          };
        };
      };
    };
    LineController: unknown;
    BarController: unknown;
    ScatterController: unknown;
    DoughnutController: unknown;
    PieController: unknown;
    RadarController: unknown;
    PolarAreaController: unknown;
    BubbleController: unknown;
    LineElement: unknown;
    PointElement: unknown;
    BarElement: unknown;
    ArcElement: unknown;
    LinearScale: unknown;
    CategoryScale: unknown;
    RadialLinearScale: unknown;
    LogarithmicScale: unknown;
    Filler: unknown;
    Tooltip: unknown;
    Legend: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadAndRegisterChartModule(importChart?: () => Promise<unknown>, register?: (mod: ChartJsModule) => void): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadChartJs(): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadChartModule(importChart?: () => Promise<unknown>): Promise<ChartJsModule | null>`

- **`components-charts-chart-chart-feature-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `ChartPluginCapability {
    id: string;
    [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadAnnotationPlugin(importAnnotation?: () => Promise<unknown>): Promise<AnnotationPlugin | undefined>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndAnnotation(loadChart: () => Promise<ChartJsModule | null>, importAnnotation?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<AnnotationPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithAnnotationResult(importAnnotation?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<AnnotationPlugin>>`

- **`components-charts-chart-chart-legend-visibility-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartLegendKey = string | number`
  `LyraChartLegendVisibilityChangeDetail {
    readonly datasetIndex: number;
    readonly visible: boolean;
    readonly hiddenDatasets: readonly number[];
    readonly datasetKey?: LyraChartLegendKey;
    readonly hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatumVisibilityChangeDetail {
    readonly index: number;
    readonly visible: boolean;
    readonly hiddenDatums: readonly number[];
    readonly datumKey?: LyraChartLegendKey;
    readonly hiddenDatumKeys?: readonly LyraChartLegendKey[];
  }`
  `LyraChartLegendMode = 'auto' | 'dataset' | 'datum'`
  `LyraChartLegendDisplay = 'auto' | 'label' | 'value' | 'percentage' | 'value-percentage'`

- **`components-charts-chart-chart-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndZoom(importChart?: () => Promise<unknown>, importZoom?: () => Promise<unknown>, needsZoom?: boolean): Promise<{
    mod: ChartJsModule;
    zoomPlugin: ZoomPlugin | undefined;
  } | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndDataLabels(loadChart: () => Promise<ChartJsModule | null>, importDataLabels?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndRegisterZoom(loadChart: () => Promise<ChartJsModule | null>, importZoom?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<ZoomPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithDataLabels(importDataLabels?: () => Promise<unknown>): Promise<{
    mod: ChartJsModule;
    plugin: DataLabelsPlugin | undefined;
  } | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithDataLabelsResult(importDataLabels?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithZoom(importZoom?: () => Promise<unknown>): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithZoomResult(importZoom?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<ZoomPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadDataLabelsPlugin(importDataLabels?: () => Promise<unknown>): Promise<DataLabelsPlugin | undefined>`

- **`components-charts-chart-chart-preload-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `LyraChartPreloadOptions {
    readonly zoom?: boolean;
    readonly dataLabels?: boolean;
    readonly annotations?: boolean;
    readonly boxPlot?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `LyraChartPreloadResult {
    readonly core: boolean;
    readonly zoom?: boolean;
    readonly dataLabels?: boolean;
    readonly annotations?: boolean;
    readonly boxPlot?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `preloadCharts(options?: LyraChartPreloadOptions): Promise<LyraChartPreloadResult>`

- **`components-charts-chart-chart-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartSnapshotOptions {
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly includeLegend?: boolean | undefined;
    readonly background?: string | undefined;
  }`
  `LyraChartAnnotation {
    readonly axis?: LyraChartIndexAxis;
    readonly value?: number;
    readonly from?: number;
    readonly to?: number;
    readonly label?: string;
    readonly tone?: LyraVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartArea {
    readonly top: number;
    readonly left: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartConfiguration {
    type?: string;
    data?: LyraChartDataConfiguration;
    options?: object;
    plugins?: LyraChartPlugin[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDataConfiguration {
    labels?: unknown[];
    datasets?: LyraChartDatasetConfiguration[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatasetConfiguration {
    type?: string;
    label?: unknown;
    data?: unknown[];
    hidden?: boolean;
    axis?: string;
    yAxisID?: string;
    stack?: string;
    noTooltip?: boolean;
    fill?: unknown;
    backgroundColor?: unknown;
    borderColor?: unknown;
    borderRadius?: unknown;
    borderWidth?: unknown;
    maxBarThickness?: number;
    borderDash?: unknown;
    color?: unknown;
    pointStyle?: unknown;
    pointBackgroundColor?: unknown;
    pointRadius?: unknown;
    segment?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatumActivateDetail<TKind extends LyraChartDatumKind = LyraChartDatumKind, TValue = unknown> {
    readonly binRange?: readonly [number, number];
    readonly upperInclusive?: boolean;
    readonly kind: TKind;
    readonly datasetIndex: number;
    readonly index: number;
    readonly label: string | undefined;
    readonly value: TValue;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartFormatterContext {
    readonly value: number;
    readonly surface: LyraChartFormatSurface;
    readonly datasetIndex?: number;
    readonly index?: number;
    readonly label?: string;
    readonly seriesLabel?: string;
    readonly statistic?: LyraChartStatistic;
    readonly axis?: LyraChartFormatterAxis;
    readonly percentage?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartFormatterAxis = 'x' | 'y' | 'y2' | 'r'`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `ChartHit {
    datasetIndex: number;
    index: number;
  }`
  `RuntimeChart {
    render?(): void;
    data: {
      labels?: unknown[];
      datasets: LyraChartDatasetConfiguration[];
    };
    options: Record<string, unknown>;
    config: {
      type?: unknown;
    };
    legend?: unknown;
    chartArea?: LyraChartArea;
    destroy(): void;
    update(mode?: string): void;
    toBase64Image?(): string;
    getElementsAtEventForMode(event: Event, mode: string, options: Record<string, unknown>, useFinalPosition: boolean): ChartHit[];
    getDatasetMeta?(index: number): {
      hidden: boolean | null;
    };
    isDatasetVisible(index: number): boolean;
    setDatasetVisibility(index: number, visible: boolean): void;
    getDataVisibility?(index: number): boolean;
    toggleDataVisibility?(index: number): void;
    getZoomedScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
    zoomScale?(id: string, range: { min: number; max: number }, mode?: string): void;
  }`
  `LyraChartInstance extends RuntimeChart {
    // Inherited from RuntimeChart.
    render?(): void;
    data: {
      labels?: unknown[];
      datasets: LyraChartDatasetConfiguration[];
    };
    options: Record<string, unknown>;
    config: {
      type?: unknown;
    };
    legend?: unknown;
    chartArea?: LyraChartArea;
    destroy(): void;
    update(mode?: string): void;
    toBase64Image?(): string;
    getElementsAtEventForMode(event: Event, mode: string, options: Record<string, unknown>, useFinalPosition: boolean): ChartHit[];
    getDatasetMeta?(index: number): {
      hidden: boolean | null;
    };
    isDatasetVisible(index: number): boolean;
    setDatasetVisibility(index: number, visible: boolean): void;
    getDataVisibility?(index: number): boolean;
    toggleDataVisibility?(index: number): void;
    getZoomedScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
    zoomScale?(id: string, range: { min: number; max: number }, mode?: string): void;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartPlugin {
    readonly id: string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartPoint {
    readonly x: number;
    readonly y: number;
    readonly r?: number;
    readonly id?: string | number;
    readonly label?: string;
     readonly colorValue?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartBandPoint {
    readonly x: number;
    readonly lower: number | null;
    readonly upper: number | null;
  }`
  `LyraChartZoomLimits {
    readonly x?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
    readonly y?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartSeries {
    readonly label: string;
    readonly data?: readonly (number | null)[];
    readonly points?: readonly LyraChartPoint[];
    readonly bandPoints?: readonly LyraChartBandPoint[];
    readonly legend?: boolean;
    readonly fitAxes?: boolean;
    readonly color?: string | readonly string[];
    readonly fill?: boolean;
    readonly width?: number;
    readonly borderRadius?: LyraChartBorderRadius;
    readonly maxBarThickness?: number;
    readonly dash?: boolean | readonly number[];
    readonly noTooltip?: boolean;
    readonly axis?: 'y' | 'y2';
    readonly stack?: string;
    readonly pointColors?: readonly string[];
    readonly pointRadius?: number | readonly number[];
    readonly segmentColors?: readonly string[];
    readonly type?: 'line' | 'bar' | 'band';
    readonly lower?: readonly (number | null)[];
    readonly upper?: readonly (number | null)[];
    readonly bandOpacity?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraCsvDecimalOption = LyraCsvDecimal | 'auto'` — selects a decimal point, a decimal comma,
  or the effective locale's decimal mark.
  `LyraCsvTextOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly lineEnding?: string;
  }` — CSV export options for `lr-chart`, `lr-lite-chart`, `lr-box-plot`, `lr-heatmap` and
  `lr-pivot-table`. The delimiter defaults to `,` and `'auto'` follows the effective locale.
  The decimal mark defaults to `'auto'` with the auto delimiter and `'.'` otherwise. The
  line ending defaults to CRLF.

- **`components-charts-chart-histogram-bin-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `binValues(values: readonly number[], binCount: number, locale?: string, closure?: LyraHistogramBinClosure): HistogramBucket[]`
  Import: `@aceshooting/lyra-ui`.
  `HistogramBucket {
    label: string;
    count: number;
  }`

- **`components-charts-chart-histogram-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/histogram.class.js`.
  `binnedBuckets(el: {
    readonly samples?: readonly LyraHistogramSample[] | null;
    readonly distribution?: LyraHistogramDistribution | null;
    readonly bins: number;
    readonly binEdges?: readonly number[] | null;
    readonly binClosure?: LyraHistogramBinClosure;
    readonly withTailBins?: boolean;
    readonly values: readonly number[];
  }): HistogramBucket[]`

- **`components-charts-chart-lite-chart-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js`.
  `LyraLiteChartTimeComparison {
    readonly series?: Readonly<Record<string, { readonly dash?: boolean | readonly number[]; readonly tolerance?: number; readonly boundOnly?: boolean; readonly legend?: boolean; readonly legendGroup?: string }>>;
    readonly bands?: readonly { readonly lower: string; readonly upper: string; readonly label: string; readonly opacity?: number }[];
    readonly format?: (time: number, rows: readonly LyraLiteChartTimeReading[]) => string;
  }`
  `LyraLiteChartTimeReading {
    readonly id: string;
    readonly label: string;
    readonly sampleTime: number | null;
    readonly value: number | null;
  }`
  `LyraLiteChartBarInteraction = 'point' | 'category'`
  `LyraLiteChartExportFormat = 'csv' | 'svg' | 'png'`
  `LyraLiteChartExportOptions extends LyraCsvTextOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly lineEnding?: string;
    readonly standalone?: boolean | undefined;
  }` — `lr-data-view`'s `exportData()` options: the inherited CSV fields shape CSV text, and
  `standalone: true` returns the chart's `exportStandaloneSvg()` form instead of its raw SVG.
  The same module exports the shared `LyraChartSnapshotOptions` interface.
  `LyraLiteChartCategoryActivateDetail {
    readonly index: number;
    readonly label: string;
  }`
  `LyraLiteChartZoomDetail {
    readonly zoomed: boolean;
    readonly range?: LyraChartCategoryRange;
  }`
  `LyraLiteChartPoint {
    readonly x: number;
    readonly y: number;
    readonly label?: string;
    readonly r?: number;
    readonly color?: string;
  }`
  `LyraLiteChartSeries {
    readonly nullStyle?: LyraLiteChartNullStyle;
    readonly label: string;
    readonly data: readonly (number | null)[];
    readonly points?: readonly LyraLiteChartPoint[];
    readonly color?: string;
    readonly colors?: readonly string[];
    readonly legend?: boolean;
    readonly legendGroup?: string;
    readonly dash?: boolean | readonly number[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js`.
  `LyraLiteChartTableCellContext {
    kind: LyraLiteChartTableCellKind;
    datasetIndex: number | null;
    index: number;
    label: string;
    seriesLabel: string | null;
  }`

- **`components-charts-chart-3d-chart-3d-contracts`** — Data, axis, camera and event types for `lr-chart-3d`.
  `Chart3dType` is `'scatter' | 'bubble' | 'line'`. Import the types with `import type` from
  `@aceshooting/lyra-ui`, or from `@aceshooting/lyra-ui/components/charts/chart-3d/chart-3d.class.js`.
  `LyraChart3dColumns {
    readonly ids: readonly string[];
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly z: Float32Array;
    readonly size?: Float32Array;
    readonly category?: Uint16Array;
    readonly categories?: readonly string[];
    readonly labels?: readonly string[];
  }`
  `LyraChart3dAxis {
    readonly label?: string;
    readonly unit?: string;
  }`
  `LyraChart3dCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: { readonly x: number; readonly y: number; readonly z: number };
  }`
  `LyraChart3dRow {
    readonly id: string;
    readonly index: number;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly size?: number;
    readonly category?: string;
  }`
  `LyraChart3dSelectDetail {
    readonly id: string;
    readonly index: number;
  }`
