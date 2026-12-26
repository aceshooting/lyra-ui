import type { TemplateResult, nothing } from 'lit';
import type { LyraElement, LyraEmitArgs } from '../../../internal/lyra-element.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { ChartJsModule } from './chart-core-loader.js';
export { loadChartJs } from './chart-core-loader.js';
import { ChartPaint } from './chart-paint.js';
import { ChartLayout } from './chart-layout.js';
import { ChartInteraction } from './chart-interaction.js';
import { ChartCanvas } from './chart-canvas.js';
import { ChartSurface } from './chart-surface.js';
import {
  ChartFeatureController,
  loadChartAnnotationFeature,
  loadChartCoreWithZoom,
  loadChartDataLabelsFeature,
  loadChartZoomFeature,
  type ChartFeatureHost,
  type ChartFeatureState,
} from './chart-feature-controller.js';
export {
  loadChartAnnotationFeature,
  loadChartCoreWithZoom,
  loadChartDataLabelsFeature,
  loadChartZoomFeature,
  type ChartFeatureState,
};
import { ChartCanvasRenderer, type ChartCanvasRenderHost } from './chart-renderer.js';
import { ChartStreamBuffer, canUseChartStreamBuffer } from './chart-stream-buffer.js';
export { ChartStreamBuffer, canUseChartStreamBuffer };
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import {
  proposeVisibilityToggle,
  type LyraChartDatumVisibilityChangeDetail,
  type LyraChartLegendVisibilityChangeDetail,
} from './chart-legend-visibility.js';
import type { ChartHost, LyraChartEventMap, LyraChartLayoutPosition } from './chart-host.js';
import type { ChartModel, RuntimeChartConfiguration } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartTokenCache } from './chart-token-cache.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartPreparedController } from './chart-prepared-controller.js';
import type { formatPreparedSeriesSummary, LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSpatialBounds } from '../../../utilities/data-spatial.js';
import type {
  LyraChartConfiguration,
  LyraChartDatasetConfiguration,
  LyraChartPlugin,
  RuntimeChart,
} from './chart-types.js';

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

export interface ChartRuntimeStateBridge {
  readonly usesChartJs: boolean;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly effectiveLocale: string;
  readonly zoomed: boolean;
  loading: boolean;
  loadFailed: boolean;
  canvasUnavailable: boolean;
  chart: RuntimeChart | undefined;
  chartJsModule: ChartJsModule | undefined;
  rendererReady: Promise<void> | undefined;
  readonly dataTableVisible: boolean;
  readonly keyboardDatumAnnouncement: string;
  readonly visible: boolean;
  readonly samplingWidth: number;
  readonly hasPointDetails: boolean;
  readonly hidesRadialTickLabels: boolean;
  localize(key: keyof LyraLocaleStrings): string;
  updateBrowserDerivedState(fn: () => void): void;
  setZoomed(value: boolean): void;
  binColors(): readonly string[] | undefined;
  decorate(dataset: LyraChartDatasetConfiguration, type: string, forced: boolean): LyraChartDatasetConfiguration;
  palette(): string[];
  scaleBounds(): { min?: number; max?: number };
  activateBin(index: number): Record<string, unknown> | undefined;
  selectSource(dataset: number, index: number): void;
  announce(value: string): void;
  canvas(): HTMLCanvasElement | undefined;
  plugins(): readonly LyraChartPlugin[];
  legendPosition(): LyraChartLayoutPosition;
  legendLayoutPosition(): 'top' | 'right' | 'bottom' | 'left';
  datasetVisibilityProposal(detail: LyraChartLegendVisibilityChangeDetail): LyraChartLegendVisibilityChangeDetail;
  commitDatasetVisibility(detail: LyraChartLegendVisibilityChangeDetail): void;
  summary(): string | undefined;
  dependencies(): readonly unknown[];
  loadLibrary(withZoom: boolean): Promise<ChartJsModule | null>;
  loadZoomFeature(): ReturnType<typeof loadChartZoomFeature>;
  loadDataLabelsFeature(): ReturnType<typeof loadChartDataLabelsFeature>;
  loadAnnotationFeature(): ReturnType<typeof loadChartAnnotationFeature>;
  drawIfVisible(): void;
  measureWidth(): void;
  preparedDataInput(): LyraChartPreparedData | null;
  effectiveConfig(): LyraChartConfiguration | undefined;
  canonicalHiddenDatasets(): readonly number[] | undefined;
  buildConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration;
  announceUnavailable(): void;
  resetZoom(): void;
  toggleDataTable(): void;
  inputLimitMessage(): string;
  renderSupplement(): TemplateResult | typeof nothing;
  withStreamedTableUpdate(update: () => void): void;
}

export interface ChartCanvasRuntimeDeps {
  readonly element: LyraElement;
  readonly host: ChartRuntimeHostBridge;
  readonly state: ChartRuntimeStateBridge;
  readonly model: ChartModel;
  readonly text: ChartText;
  readonly canvasTokens: ChartTokenCache;
  readonly chartSync: LazyChartSyncController;
  readonly getSpatialPlot: () => ChartSpatialPlot | undefined;
  readonly getPrepared: () => ChartPreparedController | undefined;
  readonly formatPreparedSummary: () => typeof formatPreparedSeriesSummary | undefined;
  emit<K extends keyof LyraChartEventMap>(name: K, ...args: LyraEmitArgs<LyraChartEventMap, K>): Event;
}

/** Lazy-loaded Chart.js canvas, paint, layout, interaction, surface, and feature-plugin runtime for `<lr-chart>`. */
export class ChartCanvasRuntime {
  readonly paint: ChartPaint;
  readonly layout: ChartLayout;
  readonly interaction: ChartInteraction;
  readonly canvas: ChartCanvas;
  readonly surface: ChartSurface;
  readonly features: ChartFeatureController;
  readonly canvasRenderer: ChartCanvasRenderer;
  readonly #host: ChartRuntimeHostBridge;
  readonly #state: ChartRuntimeStateBridge;
  readonly #model: ChartModel;
  readonly #chartSync: LazyChartSyncController;
  readonly #emit: ChartCanvasRuntimeDeps['emit'];

  constructor(deps: ChartCanvasRuntimeDeps) {
    const { host, state, model, text, canvasTokens, chartSync, getSpatialPlot, getPrepared, formatPreparedSummary } = deps;
    this.#host = host;
    this.#state = state;
    this.#model = model;
    this.#chartSync = chartSync;
    this.#emit = deps.emit;
    this.paint = new ChartPaint(host, model, text, canvasTokens, {
      binColors: () => state.binColors(),
      decorate: (dataset, type, forced) => state.decorate(dataset, type, forced),
      palette: () => state.palette(),
      hideRadialLabels: () => state.hidesRadialTickLabels,
      scaleBounds: () => state.scaleBounds(),
    });
    this.layout = new ChartLayout(host, model, {
      zoom: (value) => state.setZoomed(value),
      zoomed: () => state.zoomed,
      notify: (detail) => deps.emit('lr-zoom', detail),
      supportsZoom: () => this.features.zoomFeatureState !== 'unavailable',
    });
    this.interaction = new ChartInteraction(host, model, text, getSpatialPlot, {
      emit: deps.emit as never,
      activateBin: (index) => state.activateBin(index) as never,
      selectSource: (dataset, index) => state.selectSource(dataset, index),
      announce: (value) => state.announce(value),
      canvas: () => state.canvas(),
      sync: chartSync,
    });
    this.canvas = new ChartCanvas(host, model, text, this.paint, this.layout, this.interaction, {
      peer: () => state.chartJsModule,
      plugins: () => state.plugins(),
      hasDetails: () => state.hasPointDetails,
      legendPosition: () => state.legendPosition(),
    });
    this.surface = new ChartSurface(host, model, text, this.paint, this.interaction, getSpatialPlot, {
      visible: () => state.dataTableVisible,
      unavailable: () => state.canvasUnavailable,
      legend: () => !host.withoutLegend,
      legendPosition: () => state.legendLayoutPosition(),
      toggleDataset: (index) => this.toggleDataset(index),
      toggleDatum: (index) => this.toggleDatum(index),
      summary: () => state.summary(),
      dependencies: () => state.dependencies(),
      formatPreparedSummary,
    });
    const featureHost: ChartFeatureHost = {
      get isConnected() { return host.isConnected; },
      get updateComplete() { return host.updateComplete; },
      get zoomable() { return host.zoomable; },
      get dataLabels() { return host.dataLabels; },
      get stackTotals() { return host.stackTotals; },
      get withoutLegend() { return host.withoutLegend; },
      get usesChartJs() { return state.usesChartJs; },
      get loading() { return state.loading; },
      get loadFailed() { return state.loadFailed; },
      get chart() { return state.chart; },
      get chartJsModule() { return state.chartJsModule; },
      set chartJsModule(value) { state.chartJsModule = value; },
      get rendererReady() { return state.rendererReady; },
      set rendererReady(value) { state.rendererReady = value; },
      setLoading: (value) => { state.loading = value; },
      setLoadFailed: (value) => { state.loadFailed = value; },
      updateBrowserDerivedState: (resolve) => state.updateBrowserDerivedState(resolve),
      requestUpdate: (name, oldValue) => host.requestUpdate(name, oldValue),
      localize: (key) => state.localize(key),
      loadLibrary: (withZoom) => state.loadLibrary(withZoom),
      loadZoomFeature: () => state.loadZoomFeature(),
      loadDataLabelsFeature: () => state.loadDataLabelsFeature(),
      loadAnnotationFeature: () => state.loadAnnotationFeature(),
      discardChart: (announce, preserve) => this.canvasRenderer.discardChart(announce, preserve),
      discardForPlugin: () => this.canvasRenderer.discardForPlugin(),
      drawIfVisible: () => state.drawIfVisible(),
      measureWidth: () => state.measureWidth(),
    };
    const renderHost: ChartCanvasRenderHost = {
      get isConnected() { return host.isConnected; },
      get updateComplete() { return host.updateComplete; },
      get effectiveDirection() { return state.effectiveDirection; },
      get effectiveLocale() { return state.effectiveLocale; },
      get usesChartJs() { return state.usesChartJs; },
      get loading() { return state.loading; },
      get loadFailed() { return state.loadFailed; },
      get withoutTooltip() { return host.withoutTooltip; },
      get withoutLegend() { return host.withoutLegend; },
      get legendDisplay() { return host.legendDisplay; },
      get hasLegendFormat() { return host.formatter !== undefined || host.valueFormatter !== undefined || host.y2ValueFormatter !== undefined; },
      get zoomable() { return host.zoomable; },
      get syncGroup() { return host.syncGroup; },
      get dataTableToggle() { return host.dataTableToggle; },
      get dataTableVisible() { return state.dataTableVisible; },
      get viewport() { return host.viewport; },
      get zoomed() { return state.zoomed; },
      get keyboardDatumAnnouncement() { return state.keyboardDatumAnnouncement; },
      get rendererReady() { return state.rendererReady; },
      get chartJsModule() { return state.chartJsModule; },
      get canvasUnavailable() { return state.canvasUnavailable; },
      set canvasUnavailable(value) { state.canvasUnavailable = value; },
      get chart() { return state.chart; },
      set chart(value) { state.chart = value; },
      preparedDataInput: () => state.preparedDataInput(),
      setZoomed: (value) => state.setZoomed(value),
      emitZoom: (zoomed) => { deps.emit('lr-zoom', { zoomed }); },
      canvasElement: () => state.canvas(),
      effectiveConfig: () => state.effectiveConfig(),
      canonicalHiddenDatasets: () => state.canonicalHiddenDatasets(),
      buildConfig: (snapshotCanvas) => state.buildConfig(snapshotCanvas),
      requestUpdate: (name, oldValue) => host.requestUpdate(name, oldValue),
      announceUnavailable: () => state.announceUnavailable(),
      resetZoom: () => state.resetZoom(),
      toggleDataTable: () => state.toggleDataTable(),
      inputLimitMessage: () => state.inputLimitMessage(),
      renderSupplement: () => state.renderSupplement(),
      localize: (key) => state.localize(key),
    };
    this.features = new ChartFeatureController(featureHost, this.paint, this.canvas);
    this.canvasRenderer = new ChartCanvasRenderer(
      deps.element,
      renderHost,
      model,
      text,
      this.paint,
      this.layout,
      this.interaction,
      this.surface,
      canvasTokens,
      chartSync,
      this.features,
      getPrepared,
    );
  }

  buildConfig(model: ChartModel, spatialPlot: ChartSpatialPlot | undefined, snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration {
    return model.spatialActive && spatialPlot
      ? spatialPlot.buildSpatialConfig(snapshotCanvas)
      : this.canvas.buildConfig();
  }

  renderCanvasChart(descriptionId: string, dataTableId: string): TemplateResult {
    return this.canvasRenderer.renderCanvasChart(descriptionId, dataTableId);
  }

  #canStreamAllMarks(): boolean {
    if (this.#host.sampling !== 'none') return false;
    const type = this.#model.type();
    if (type !== 'line' && type !== 'bar') return false;
    const config = this.#state.effectiveConfig();
    const options = config?.options as Record<string, unknown> | undefined;
    const axis = options?.['indexAxis'] === 'y' ? 'y' : this.#model.effectiveIndexAxis();
    const scales = options?.['scales'] as Record<string, Record<string, unknown> | undefined> | undefined;
    const scaleType = scales?.[axis]?.['type'];
    return scaleType === undefined || scaleType === 'category';
  }

  flushStreamBuffer(buffer: ChartStreamBuffer): void {
    const host = this.#host;
    const state = this.#state;
    const model = this.#model;
    if (!host.isConnected) return;
    const canSyncInPlace =
      state.visible &&
      state.usesChartJs &&
      state.chart !== undefined &&
      !state.loading &&
      !state.loadFailed &&
      !state.canvasUnavailable &&
      !model.spatialActive &&
      !model.preparedActive &&
      !model.hasExplicitConfigData() &&
      !state.zoomed &&
      !model.categoryWindow &&
      !host.stackTotals &&
      model.visualSeries === undefined &&
      model.type() === this.canvasRenderer.builtType &&
      !model.isSliceChart();

    if (canSyncInPlace) {
      let synced = false;
      this.canvasRenderer.withCanvasRenderer(() => {
        synced = buffer.syncToChart(state.chart!, {
          maxRecords: normalizeChartRecordLimit(host.maxRecords),
          width: state.samplingWidth,
          allowAllMarks: this.#canStreamAllMarks(),
          model,
        });
        if (!synced) return;
        state.chart!.update('none');
        this.layout.updateChartArea(state.chart!);
      });
      if (synced) {
        const syncedGroup = typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '';
        const legendNeedsDom =
          !host.withoutLegend &&
          host.legendDisplay !== 'label' &&
          (host.legendDisplay !== 'auto' ||
            host.formatter !== undefined ||
            host.valueFormatter !== undefined ||
            host.y2ValueFormatter !== undefined);
        model.legendDataGeneration = {};
        this.surface.descriptionMemo = undefined;
        this.surface.legendMemo = undefined;
        if (state.dataTableVisible || legendNeedsDom || syncedGroup) {
          this.surface.dataTableRows = undefined;
          this.surface.clearDeferredTable();
          if (syncedGroup) {
            this.#chartSync.update(host.syncGroup, this.interaction.syncCompatible(), true);
          }
          if (state.dataTableVisible || legendNeedsDom) {
            host.requestUpdate('streamSurface', null);
          }
        } else {
          this.surface.deferStreamedTable();
          this.surface.dataTableRows = undefined;
        }
        return;
      }
    }
    state.withStreamedTableUpdate(() => {
      model.changed = true;
      host.requestUpdate('datasets', undefined);
    });
  }

  toggleDataset(datasetIndex: number): void {
    const host = this.#host;
    const state = this.#state;
    const model = this.#model;
    const chart = state.chart;
    const generation = model.legendDataGeneration;
    if (!chart) return;
    const datasetCount = model.effectiveData().datasets.length;
    if (datasetIndex < 0 || datasetIndex >= datasetCount) return;
    const stale = () => !host.isConnected || state.chart !== chart || generation !== model.legendDataGeneration;
    const toggle = proposeVisibilityToggle(
      datasetIndex,
      model.effectiveHiddenDatasetIndexes(),
      ({ visible, nextHidden }) => state.datasetVisibilityProposal({ datasetIndex, visible, hiddenDatasets: nextHidden }),
      (detail) => this.#emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      stale,
    );
    if (!toggle) return;
    const { detail } = toggle;
    state.commitDatasetVisibility(detail);
    const appliedVisibility = { chart, hidden: state.canonicalHiddenDatasets() };
    this.canvasRenderer.withCanvasRenderer(() => {
      model.applyDatasetVisibility();
      chart.update('none');
    }, () => {
      model.appliedLegendVisibility = appliedVisibility;
      host.requestUpdate('canvasPresentation', null);
      this.#emit('lr-legend-visibility-change', detail);
    });
  }

  toggleDatum(index: number): void {
    const host = this.#host;
    const state = this.#state;
    const model = this.#model;
    const chart = state.chart;
    const generation = model.legendDataGeneration;
    if (!chart || !model.isSliceChart()) return;
    const count = model.dataTableSample().rowCount;
    if (index < 0 || index >= count) return;
    const stale = () => !host.isConnected || state.chart !== chart || generation !== model.legendDataGeneration;
    const toggle = proposeVisibilityToggle(
      index,
      model.hiddenDatumIndexes(count),
      ({ visible, nextHidden }): LyraChartDatumVisibilityChangeDetail => {
        const keyed = model.datumVisibilityByKey.resolve(host.datumKeys, host.hiddenDatumKeys, count)?.toggle(index, visible);
        return { index, visible, hiddenDatums: nextHidden, ...(keyed && { datumKey: keyed.key, hiddenDatumKeys: keyed.hidden }) };
      },
      (detail) => this.#emit('lr-datum-visibility-change-request', detail, { cancelable: true }),
      stale,
    );
    if (!toggle) return;
    const { detail } = toggle;
    if (detail.hiddenDatumKeys) host.hiddenDatumKeys = detail.hiddenDatumKeys;
    else host.hiddenDatums = toggle.nextHidden;
    this.canvasRenderer.withCanvasRenderer(() => {
      model.applyDatumVisibility();
      chart.update('none');
    }, () => {
      this.#emit('lr-datum-visibility-change', detail);
    });
  }
}

export function createChartCanvasRuntime(deps: ChartCanvasRuntimeDeps): ChartCanvasRuntime {
  return new ChartCanvasRuntime(deps);
}
