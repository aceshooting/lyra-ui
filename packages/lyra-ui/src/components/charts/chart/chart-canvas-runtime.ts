import type { TemplateResult, nothing } from 'lit';
import type { LyraElement, LyraEmitArgs } from '../../../internal/lyra-element.js';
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
  type ChartFeatureState,
} from './chart-feature-controller.js';
export {
  loadChartAnnotationFeature,
  loadChartCoreWithZoom,
  loadChartDataLabelsFeature,
  loadChartZoomFeature,
  type ChartFeatureState,
};
import { ChartCanvasRenderer, legendShowsValues } from './chart-renderer.js';
import { ChartStreamBuffer, canUseChartStreamBuffer } from './chart-stream-buffer.js';
export { ChartStreamBuffer, canUseChartStreamBuffer };
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import {
  proposeVisibilityToggle,
  type LyraChartDatumVisibilityChangeDetail,
} from './chart-legend-visibility.js';
import type { LyraChartEventMap } from './chart-host.js';
import type { ChartRuntimeHostBridge, ChartRuntimeStateBridge } from './chart-runtime-bridge.js';
import type { ChartModel, RuntimeChartConfiguration } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartTokenCache } from './chart-token-cache.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartPreparedController } from './chart-prepared-controller.js';
import type { formatPreparedSeriesSummary } from './chart-prepared-data.js';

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
  readonly scaleBounds: () => { min?: number; max?: number };
  readonly measureWidth: () => void;
  readonly announceUnavailable: () => void;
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
      scaleBounds: deps.scaleBounds,
    });
    this.layout = new ChartLayout(host, model, {
      zoom: (value) => { state.zoomed = value; },
      zoomed: () => state.zoomed,
      notify: (detail) => deps.emit('lr-zoom', detail),
      supportsZoom: () => this.features.zoomFeatureState !== 'unavailable',
    });
    this.interaction = new ChartInteraction(host, model, text, getSpatialPlot, {
      emit: deps.emit as never,
      activateBin: (index) => state.activateBin(index) as never,
      selectSource: (dataset, index) => state.selectSource(dataset, index),
      announce: (value) => { state.keyboardDatumAnnouncement = value; },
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
    this.features = new ChartFeatureController(host, state, {
      discardChart: (announce, preserve) => this.canvasRenderer.discardChart(announce, preserve),
      discardForPlugin: () => this.canvasRenderer.discardForPlugin(),
      measureWidth: deps.measureWidth,
    }, this.paint, this.canvas);
    this.canvasRenderer = new ChartCanvasRenderer(
      deps.element,
      host,
      state,
      {
        emitZoom: (zoomed) => { deps.emit('lr-zoom', { zoomed }); },
        announceUnavailable: deps.announceUnavailable,
      },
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

  renderCanvasChart(descriptionId: string, dataTableId: string, legend: TemplateResult | typeof nothing): TemplateResult {
    return this.canvasRenderer.renderCanvasChart(descriptionId, dataTableId, legend);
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
      host.chart !== undefined &&
      !state.loading &&
      !state.loadFailed &&
      !state.canvasUnavailable &&
      !model.spatialActive &&
      !model.preparedActive &&
      !model.hasExplicitConfigData() &&
      !state.zoomed &&
      !model.categoryWindow &&
      !host.stackTotals &&
      // Their callbacks keep the data they were built with.
      !host.zoomable &&
      !host.dataLabels &&
      model.visualSeries === undefined &&
      model.type() === this.canvasRenderer.builtType &&
      !model.isSliceChart();

    if (canSyncInPlace) {
      const generation = buffer.generation;
      let synced = false;
      this.canvasRenderer.withCanvasRenderer(() => {
        synced = buffer.syncToChart(host.chart!, {
          maxRecords: normalizeChartRecordLimit(host.maxRecords),
          width: state.samplingWidth,
          allowAllMarks: this.#canStreamAllMarks(),
          model,
        });
        if (!synced) return;
        host.chart!.update('none');
        this.layout.updateChartArea(host.chart!);
      });
      if (synced) {
        const syncedGroup = typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '';
        const legendNeedsDom = legendShowsValues(host);
        model.legendDataGeneration = {};
        model.drawnData = { buffer, generation };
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
    const chart = host.chart;
    const generation = model.legendDataGeneration;
    if (!host.isConnected) return;
    const datasetCount = model.effectiveData().datasets.length;
    if (datasetIndex < 0 || datasetIndex >= datasetCount) return;
    const stale = () => !host.isConnected || (chart !== undefined && host.chart !== chart) || generation !== model.legendDataGeneration;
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
    const commit = () => {
      host.requestUpdate('canvasPresentation', null);
      this.#emit('lr-legend-visibility-change', detail);
    };
    // A plot that is not on screen, or not drawn yet, takes the state from its next draw.
    if (!chart || !state.visible) { commit(); return; }
    const appliedVisibility = { chart, hidden: state.canonicalHiddenDatasets() };
    this.canvasRenderer.withCanvasRenderer(() => {
      model.applyDatasetVisibility();
      chart.update('none');
    }, () => {
      model.appliedLegendVisibility = appliedVisibility;
      commit();
    });
  }

  toggleDatum(index: number): void {
    const host = this.#host;
    const model = this.#model;
    const chart = host.chart;
    const generation = model.legendDataGeneration;
    if (!host.isConnected || !model.isSliceChart()) return;
    const count = model.dataTableSample().rowCount;
    if (index < 0 || index >= count) return;
    const stale = () => !host.isConnected || (chart !== undefined && host.chart !== chart) || generation !== model.legendDataGeneration;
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
    const commit = () => { this.#emit('lr-datum-visibility-change', detail); };
    if (!chart || !this.#state.visible) { commit(); return; }
    this.canvasRenderer.withCanvasRenderer(() => {
      model.applyDatumVisibility();
      chart.update('none');
    }, commit);
  }
}

export function createChartCanvasRuntime(deps: ChartCanvasRuntimeDeps): ChartCanvasRuntime {
  return new ChartCanvasRuntime(deps);
}
