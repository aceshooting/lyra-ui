import type { TemplateResult, nothing } from 'lit';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { LyraSpatialBounds } from '../../../utilities/data-spatial.js';
import type { ChartJsModule } from './chart-core-loader.js';
import type {
  AnnotationPlugin,
  ChartFeatureLoadResult,
  ChartPluginCapability,
  DataLabelsPlugin,
} from './chart-feature-loader.js';
import type { ChartHost, LyraChartLayoutPosition } from './chart-host.js';
import type { LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import type { RuntimeChartConfiguration } from './chart-model.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraChartConfiguration, LyraChartDatasetConfiguration, LyraChartPlugin } from './chart-types.js';

/** Public chart settings the canvas runtime reads. The chart passes itself. */
export interface ChartRuntimeHostBridge extends ChartHost {
  readonly isConnected: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly zoomable: boolean;
  readonly dataLabels: boolean;
  readonly stackTotals: boolean;
  readonly withoutLegend: boolean;
  readonly withoutTooltip: boolean;
  readonly syncGroup: string;
  readonly dataTableToggle: boolean;
  readonly viewport: LyraSpatialBounds | null;
  readonly maxRecords: number;
  readonly sampling: 'auto' | 'none';
  hiddenDatums: readonly number[];
  hiddenDatumKeys?: readonly (string | number)[] | undefined;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/** Private chart state and overridable steps, handed on unchanged to every part of the canvas runtime. */
export interface ChartRuntimeStateBridge {
  readonly usesChartJs: boolean;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly effectiveLocale: string;
  zoomed: boolean;
  loading: boolean;
  loadFailed: boolean;
  canvasUnavailable: boolean;
  chartJsModule: ChartJsModule | undefined;
  rendererReady: Promise<void> | undefined;
  readonly dataTableVisible: boolean;
  keyboardDatumAnnouncement: string;
  readonly visible: boolean;
  readonly samplingWidth: number;
  readonly hasPointDetails: boolean;
  readonly hidesRadialTickLabels: boolean;
  localize(key: keyof LyraLocaleStrings): string;
  updateBrowserDerivedState(fn: () => void): void;
  binColors(): readonly string[] | undefined;
  decorate(dataset: LyraChartDatasetConfiguration, type: string, forced: boolean): LyraChartDatasetConfiguration;
  palette(): string[];
  activateBin(index: number): Record<string, unknown> | undefined;
  selectSource(dataset: number, index: number): void;
  canvas(): HTMLCanvasElement | undefined;
  plugins(): readonly LyraChartPlugin[];
  legendPosition(): LyraChartLayoutPosition;
  legendLayoutPosition(): 'top' | 'right' | 'bottom' | 'left';
  datasetVisibilityProposal(detail: LyraChartLegendVisibilityChangeDetail): LyraChartLegendVisibilityChangeDetail;
  commitDatasetVisibility(detail: LyraChartLegendVisibilityChangeDetail): void;
  summary(): string | undefined;
  dependencies(): readonly unknown[];
  loadLibrary(withZoom: boolean): Promise<ChartJsModule | null>;
  loadZoomFeature(): Promise<ChartFeatureLoadResult<ChartPluginCapability>>;
  loadDataLabelsFeature(): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>;
  loadAnnotationFeature(): Promise<ChartFeatureLoadResult<AnnotationPlugin>>;
  drawIfVisible(): void;
  preparedDataInput(): LyraChartPreparedData | null;
  effectiveConfig(): LyraChartConfiguration | undefined;
  canonicalHiddenDatasets(): readonly number[] | undefined;
  buildConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration;
  resetZoom(): void;
  toggleDataTable(): void;
  inputLimitMessage(): string;
  renderSupplement(): TemplateResult | typeof nothing;
  withStreamedTableUpdate(update: () => void): void;
}
