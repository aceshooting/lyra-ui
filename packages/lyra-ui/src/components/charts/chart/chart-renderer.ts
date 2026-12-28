import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { renderChartDataTableToggle, renderChartDataTruncation } from '../../../internal/chart-data-table.js';
import { excludedFromAxisFit, fitChartScaleToIncludedDatasets } from './chart-axis-fit.js';
import { chartBandOpacity, drawChartBands, extendChartBandLimits } from './chart-band.js';
import { tooltipIsolationHook } from './chart-bidi.js';
import { projectChartPlugins } from './chart-input-projection.js';
import type { ChartRuntimeHostBridge, ChartRuntimeStateBridge } from './chart-runtime-bridge.js';
import type { ChartInteraction } from './chart-interaction.js';
import type { ChartLayout } from './chart-layout.js';
import type { ChartModel } from './chart-model.js';
import type { ChartPaint } from './chart-paint.js';
import type { ChartSnapshotController, LyraChartSnapshotOptions } from './chart-snapshot.js';
import type { ChartSurface } from './chart-surface.js';
import { createCanvasChart, disposeChart, guardCanvasRenderer } from './chart-surface-shared.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import type { ChartText } from './chart-text.js';
import type { ChartTokenCache } from './chart-token-cache.js';
import type { LyraChartConfiguration, LyraChartPlugin, RuntimeChart } from './chart-types.js';
import type { ChartFeatureController } from './chart-feature-controller.js';
import type { ChartPreparedController } from './chart-prepared-controller.js';

export interface ChartRenderHooks {
  emitZoom(zoomed: boolean): void;
  announceUnavailable(): void;
}

/** Whether the DOM legend prints values, so new data has to render it again. */
export function legendShowsValues(host: ChartRuntimeHostBridge): boolean {
  return !host.withoutLegend &&
    host.legendDisplay !== 'label' &&
    (host.legendDisplay !== 'auto' ||
      host.formatter !== undefined || host.valueFormatter !== undefined || host.y2ValueFormatter !== undefined);
}

/** Whether the rendered Chart.js canvas has no pointer interactions enabled. */
function isNonInteractiveChartCanvas(
  host: Pick<ChartRuntimeHostBridge, 'withoutTooltip' | 'zoomable' | 'syncGroup'>,
  config: LyraChartConfiguration | undefined,
): boolean {
  const options = isSafeNonArrayObject(config?.options) ? (config.options as Record<string, unknown>) : undefined;
  const events = options?.['events'];
  if (Array.isArray(events) && events.length === 0) return true;
  const plugins = isSafeNonArrayObject(options?.['plugins']) ? (options!['plugins'] as Record<string, unknown>) : undefined;
  const tooltip = plugins?.['tooltip'];
  const tooltipDisabled =
    host.withoutTooltip ||
    tooltip === false ||
    (isSafeNonArrayObject(tooltip) && (tooltip as Record<string, unknown>)['enabled'] === false);
  const synced = typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '';
  return tooltipDisabled && !host.zoomable && !synced;
}

/** Owns Chart.js canvas drawing, snapshot capture, and canvas-surface rendering for `<lr-chart>`. */
export class ChartCanvasRenderer {
  builtType?: string;
  builtPlugins: LyraChartPlugin[] = [];
  #lastPreparedStyleKey?: string;
  #cancelPreparedSettle?: () => void;
  /** Runs until the frame after the last direct update; replacements arriving meanwhile wait for it. */
  readonly #directFrame: OwnedFrame;
  #directWaiting = false;
  #snapshots?: ChartSnapshotController;
  #snapshotDisconnectGeneration = 0;
  readonly snapshots = {
    disconnect: (): void => {
      this.#snapshotDisconnectGeneration += 1;
      this.#snapshots?.disconnect();
    },
  };
  readonly withCanvasRenderer: ReturnType<typeof guardCanvasRenderer>;

  readonly #chartAreaPlugin: {
    id: string;
    afterLayout(chart: RuntimeChart): void;
    afterUpdate(chart: RuntimeChart): void;
    beforeTooltipDraw: ReturnType<typeof tooltipIsolationHook>;
    afterDataLimits(chart: RuntimeChart, args: { scale: Parameters<typeof extendChartBandLimits>[1] & Parameters<typeof fitChartScaleToIncludedDatasets>[1] }): void;
    beforeDatasetsDraw(chart: RuntimeChart): void;
  };

  constructor(
    owner: HTMLElement,
    private readonly host: ChartRuntimeHostBridge,
    private readonly state: ChartRuntimeStateBridge,
    private readonly hooks: ChartRenderHooks,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    private readonly paint: ChartPaint,
    private readonly layout: ChartLayout,
    private readonly interaction: ChartInteraction,
    private readonly surface: ChartSurface,
    private readonly canvasTokens: ChartTokenCache,
    private readonly chartSync: LazyChartSyncController,
    private readonly features: ChartFeatureController,
    private readonly getPrepared: () => ChartPreparedController | undefined,
  ) {
    this.#directFrame = new OwnedFrame(owner);
    this.withCanvasRenderer = guardCanvasRenderer(() => {
      this.discardChart(false);
      this.setCanvasUnavailable(true);
    });
    this.#chartAreaPlugin = {
      id: 'lyra-chart-area',
      afterLayout: (chart: RuntimeChart): void => {
        this.layout.updateChartArea(chart);
        this.layout.applyZoomLimits(chart);
      },
      afterUpdate: (chart: RuntimeChart): void => this.layout.updateDoughnutOpening(chart),
      beforeTooltipDraw: tooltipIsolationHook(() => this.state.effectiveDirection),
      afterDataLimits: (chart, args): void => {
        const refit = fitChartScaleToIncludedDatasets(chart, args.scale);
        extendChartBandLimits(chart, args.scale, refit ? excludedFromAxisFit : undefined);
      },
      beforeDatasetsDraw: (chart: RuntimeChart): void => drawChartBands(chart, () =>
        chartBandOpacity(this.paint.computedStyle().getPropertyValue('--lr-chart-band-opacity'))),
    };
  }

  discardForPlugin(): void {
    this.discardChart(true);
    this.builtType = undefined;
    this.builtPlugins = [];
  }

  discardChart(announceZoomReset: boolean, preserveZoom = false): void {
    this.model.appliedLegendVisibility = undefined;
    this.model.builtPrepared = undefined;
    this.model.drawnData = undefined;
    this.#lastPreparedStyleKey = undefined;
    this.chartSync.disconnect();
    const retiring = this.host.chart;
    this.host.chart = undefined;
    disposeChart(retiring);
    this.layout.resolvedChartArea = undefined;
    this.layout.doughnutOpening = undefined;
    if (preserveZoom || !this.state.zoomed) return;
    this.layout.setCategoryWindow();
    this.state.zoomed = false;
    if (announceZoomReset) this.hooks.emitZoom(false);
  }

  setCanvasUnavailable(unavailable: boolean): void {
    if (this.state.canvasUnavailable === unavailable) return;
    this.state.canvasUnavailable = unavailable;
    this.surface.dataTableRows = undefined;
    this.surface.clearDeferredTable();
    // Defer fallback rendering when drawing from updated().
    queueMicrotask(() => {
      if (this.host.isConnected) this.host.requestUpdate('canvasPresentation', null);
    });
    if (unavailable) this.hooks.announceUnavailable();
  }

  draw(): void {
    this.withCanvasRenderer(() => this.#drawCanvas());
  }

  /** Drops what the direct route still had to do: a complete update or the teardown covers it. */
  clearPreparedSettle(): void {
    this.#directFrame.cancel();
    this.#directWaiting = false;
    this.#clearSettleTimer();
  }

  /** Draws a replacement that still waits for its frame. */
  flushPreparedUpdate(): void {
    if (!this.#directWaiting) return;
    this.#directWaiting = false;
    this.#directFrame.cancel();
    if (!this.tryDirectPreparedUpdate(true)) this.host.requestUpdate('streamSurface', null);
  }

  #clearSettleTimer(): void {
    this.#cancelPreparedSettle?.();
    this.#cancelPreparedSettle = undefined;
  }

  #schedulePreparedSettle(): void {
    this.#clearSettleTimer();
    const view = this.paint.ownerWindow;
    if (!this.host.isConnected || !view) return;
    const handle = view.setTimeout(() => {
      this.#cancelPreparedSettle = undefined;
      if (!this.host.isConnected) return;
      this.surface.descriptionMemo = undefined;
      this.surface.dataTableRows = undefined;
      this.host.requestUpdate('streamSurface', null);
    }, 200);
    this.#cancelPreparedSettle = () => view.clearTimeout(handle);
  }

  /** Updates a live prepared line chart in place without scheduling a Lit shadow-DOM render. The first
   *  replacement draws at once; more of them before the next frame are drawn there, latest only. */
  tryDirectPreparedUpdate(eligible: boolean): boolean {
    const { host, state, model } = this;
    if (
      !eligible ||
      !host.isConnected ||
      !state.usesChartJs ||
      !host.chart ||
      state.loading ||
      state.loadFailed ||
      state.canvasUnavailable ||
      state.dataTableVisible ||
      state.zoomed ||
      model.spatialActive ||
      model.pending ||
      model.failed ||
      this.getPrepared()?.preparedInvalid ||
      !model.preparedActive ||
      model.prepared?.kind !== 'series' ||
      (typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '')
    ) {
      return false;
    }
    if (legendShowsValues(host)) return false;
    const input = state.preparedDataInput();
    if (input === null) return false;
    try {
      const kind = Object.getOwnPropertyDescriptor(input, 'kind');
      if (!kind || !('value' in kind) || kind.value !== 'series') return false;
    } catch {
      return false;
    }
    if (this.#directFrame.pending) {
      this.#directWaiting = true;
      return true;
    }
    const prepared = this.getPrepared();
    if (!prepared) return false;
    prepared.refreshPreparedModel();
    if (prepared.preparedInvalid) return false;
    const styleKey = model.preparedFastStyleKey(
      this.canvasTokens.generation,
      this.paint.hasExplicitScaleBounds(),
    );
    let updated = false;
    this.withCanvasRenderer(() => {
      updated = this.#tryInPlacePreparedUpdate(host.chart as RuntimeChart, styleKey);
    });
    if (!updated || state.canvasUnavailable) return false;
    this.#directFrame.schedule(() => this.flushPreparedUpdate());
    this.#schedulePreparedSettle();
    return true;
  }

  #tryInPlacePreparedUpdate(chart: RuntimeChart, styleKey: string | undefined): boolean {
    const { host, state, model } = this;
    const prepared = model.prepared;
    if (
      styleKey === undefined ||
      styleKey !== this.#lastPreparedStyleKey ||
      !prepared ||
      prepared.kind !== 'series' ||
      this.builtType !== 'line' ||
      this.builtPlugins.length !== 0 ||
      state.zoomed
    ) {
      return false;
    }
    const data = chart.data;
    if (!data || !Array.isArray(data.datasets) || data.datasets.length !== prepared.series.length) {
      return false;
    }
    for (let i = 0; i < prepared.series.length; i += 1) {
      const ds = data.datasets[i];
      if (!ds || ds.label !== prepared.series[i]!.label || !Array.isArray(ds.data) || Object.isFrozen(ds.data)) {
        return false;
      }
    }
    if (Array.isArray(data.labels) && !Object.isFrozen(data.labels)) {
      data.labels.length = 0;
    }
    let xMin = Number.POSITIVE_INFINITY;
    let xMax = Number.NEGATIVE_INFINITY;
    let yMin = Number.POSITIVE_INFINITY;
    let yMax = Number.NEGATIVE_INFINITY;
    for (let s = 0; s < prepared.series.length; s += 1) {
      const series = prepared.series[s]!;
      const samples = series.samples;
      const len = samples.length;
      const target = data.datasets[s]!.data as unknown[];
      const oldLen = target.length;
      target.length = len;
      for (let r = 0; r < len; r += 1) {
        const pt = samples[r];
        if (!pt) {
          target[r] = { x: samples[r + 1]?.x ?? 0, y: null };
          continue;
        }
        // `label` names the source record for chart callbacks, so a reused point must refresh it too.
        const label = String(pt.sourceIndex);
        const existing = (r < oldLen ? target[r] : undefined) as { x: number; y: number | null; label?: string } | undefined;
        if (existing && typeof existing === 'object' && 'label' in existing && !Object.isFrozen(existing)) {
          existing.x = pt.x;
          existing.y = pt.y;
          existing.label = label;
        } else {
          target[r] = { x: pt.x, y: pt.y, label };
        }
      }
      if (series.xDomain) {
        if (series.xDomain.min < xMin) xMin = series.xDomain.min;
        if (series.xDomain.max > xMax) xMax = series.xDomain.max;
      }
      if (series.yDomain) {
        if (series.yDomain.min < yMin) yMin = series.yDomain.min;
        if (series.yDomain.max > yMax) yMax = series.yDomain.max;
      }
    }
    if (chart.options) {
      chart.options['onClick'] = (event: unknown, _elements: unknown, peer: RuntimeChart) => {
        if (prepared !== model.prepared) return;
        this.interaction.handlePointClick(event, peer);
      };
    }
    const scales = chart.options?.['scales'] as Record<string, Record<string, unknown>> | undefined;
    if (scales?.['x'] && Number.isFinite(xMin) && Number.isFinite(xMax)) {
      scales['x']['min'] = xMin;
      scales['x']['max'] = xMax;
    }
    if (scales?.['y'] && Number.isFinite(yMin) && Number.isFinite(yMax)) {
      scales['y']['min'] = yMin;
      scales['y']['max'] = yMax;
    }
    model.visualRows = undefined;
    model.visualSeries = undefined;
    model.builtPrepared = prepared;
    model.changed = false;
    chart.update('none');
    this.layout.updateChartArea(chart);
    if (typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '') {
      this.chartSync.update(host.syncGroup, this.interaction.syncCompatible());
    }
    return true;
  }

  #drawCanvas(): void {
    const { host, state, model } = this;
    const prepared = this.getPrepared();
    if (
      (prepared?.spatialImport && !model.spatialActive) ||
      prepared?.preparedInvalid ||
      (model.spatialActive && model.spatial.error)
    ) {
      // The spatial viewport retains zoom across peer loss.
      this.discardChart(false, model.spatialActive && host.viewport !== null);
      return;
    }
    if (model.spatialActive && model.spatial.loading && host.chart) return;
    const canvasEl = state.canvas();
    if (!state.chartJsModule || !canvasEl || !this.paint.ownerWindow) return;
    if (!host.chart && !canvasEl.getContext('2d')) {
      this.setCanvasUnavailable(true);
      return;
    }
    const preparedStyleKey = model.preparedFastStyleKey(
      this.canvasTokens.generation,
      this.paint.hasExplicitScaleBounds(),
    );
    if (host.chart && this.#tryInPlacePreparedUpdate(host.chart as RuntimeChart, preparedStyleKey)) {
      return;
    }
    this.canvasTokens.beginThemeDraw();
    const config = state.buildConfig();
    model.scaleExtremeSlices(config);
    const effectiveType = config.type;
    const nextPlugins = projectChartPlugins(config.plugins);
    const samePlugins =
      nextPlugins.length === this.builtPlugins.length &&
      nextPlugins.every((plugin, index) => plugin === this.builtPlugins[index]);
    if (host.chart && this.builtType === effectiveType && samePlugins) {
      const zoomedBounds = state.zoomed ? host.chart.getZoomedScaleBounds?.() : undefined;
      host.chart.data = config.data;
      host.chart.options = config.options ?? {};
      model.builtPrepared = model.prepared;
      model.drawnData = model.effectiveData();
      this.#lastPreparedStyleKey = preparedStyleKey;
      model.applyDatasetVisibility();
      host.chart.update('none');
      this.layout.restoreZoomedBounds(host.chart, zoomedBounds);
      this.layout.replacingCategoryWindow = false;
      if (model.applyDatumVisibility()) host.chart.update('none');
      this.layout.updateChartArea(host.chart);
      this.chartSync.update(host.syncGroup, typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '' && this.interaction.syncCompatible());
      this.canvasTokens.rememberTheme();
      return;
    }
    this.discardChart(!model.spatialActive, model.spatialActive && host.viewport !== null);
    model.builtPrepared = model.prepared;
    model.drawnData = model.effectiveData();
    const candidate = createCanvasChart(
      state.chartJsModule.Chart,
      canvasEl,
      { ...config, plugins: [...nextPlugins, this.#chartAreaPlugin] } as never,
    ) as unknown as RuntimeChart;
    const context = candidate as unknown as {
      canvas?: HTMLCanvasElement | null;
      ctx?: CanvasRenderingContext2D | null;
    };
    if (context.canvas === null || context.ctx === null) {
      disposeChart(candidate);
      this.setCanvasUnavailable(true);
      return;
    }
    host.chart = candidate;
    this.layout.replacingCategoryWindow = false;
    this.setCanvasUnavailable(false);
    this.builtType = effectiveType;
    this.builtPlugins = [...nextPlugins];
    this.#lastPreparedStyleKey = preparedStyleKey;
    // A new peer honors dataset.hidden. Only controlled visibility needs an extra draw.
    const datasetsControlled = state.canonicalHiddenDatasets() !== undefined;
    if (datasetsControlled) model.applyDatasetVisibility();
    if (model.applyDatumVisibility() || datasetsControlled) {
      host.chart.update('none');
    }
    this.layout.updateChartArea(host.chart);
    this.chartSync.update(host.syncGroup, typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '' && this.interaction.syncCompatible());
    this.canvasTokens.rememberTheme();
  }

  async snapshotPng(owner: HTMLElement, options: LyraChartSnapshotOptions): Promise<string> {
    const { host, state, model } = this;
    if (!host.isConnected) {
      throw new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');
    }
    const disconnectGeneration = this.#snapshotDisconnectGeneration;
    const { ChartSnapshotController, renderChartPng } = await import('./chart-snapshot.js');
    if (disconnectGeneration !== this.#snapshotDisconnectGeneration || !host.isConnected) {
      throw new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');
    }
    const snapshots = (this.#snapshots ??= new ChartSnapshotController());
    return snapshots.capture(owner, options, async () => {
      await host.updateComplete;
      if (!state.usesChartJs) return undefined;
      await state.rendererReady;
      await host.updateComplete;
      await this.getPrepared()?.awaitSpatialReady();
      await this.features.awaitFeaturePlugins();
      this.flushPreparedUpdate();
      await host.updateComplete;
      if ((state.preparedDataInput() !== null && this.getPrepared()?.preparedInvalid !== false) || (model.spatialActive && (model.spatial.loading || model.spatial.error))) {
        throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
      }
      return state.usesChartJs && !state.loadFailed ? state.chartJsModule : undefined;
    }, (module, canvas, encode) => {
      this.canvasTokens.clear();
      // Offscreen data can change before redraw. Use the live chart's sampling and scale mappings.
      const rows = model.visualRows;
      const series = model.visualSeries;
      const scaled = model.scaledSliceDatasets;
      model.scaledSliceDatasets = new Set();
      try {
        const config = state.buildConfig(canvas);
        model.scaleExtremeSlices(config);
        const { afterLayout: _liveArea, afterUpdate: _liveOpening, ...paintPlugin } = this.#chartAreaPlugin;
        config.plugins = [...projectChartPlugins(config.plugins), paintPlugin];
        return renderChartPng(module, canvas, config, encode, chart => {
          if (state.canonicalHiddenDatasets() !== undefined) model.applyDatasetVisibility(chart);
          model.applyDatumVisibility(chart);
        });
      } finally {
        model.visualRows = rows;
        model.visualSeries = series;
        model.scaledSliceDatasets = scaled;
      }
    });
  }

  renderCanvasChart(descriptionId: string, dataTableId: string, legend: TemplateResult | typeof nothing): TemplateResult {
    const { host, state, surface, layout, model } = this;
    const unavailable = state.loadFailed || state.canvasUnavailable;
    const effective = model.effectiveData();
    const seriesLabels = model.dataTableSample(effective).semanticSeries.map((index) =>
      model.datasetLabel(effective.datasets[index]!, index)
    );
    const label = this.text.accessibleName(
      (seriesLabels.length
        ? getListFormat(state.effectiveLocale, { type: 'conjunction' }).format(seriesLabels)
        : '') || state.localize('chart')
    );
    const description = surface.chartDescription();
    const inputLimit = state.inputLimitMessage();
    const hasCustomDataTable = surface.hasCustomDataTable();
    const nonInteractive = isNonInteractiveChartCanvas(host, state.effectiveConfig());
    return html`
      ${unavailable
        ? html`<div part="error">${state.localize(state.loadFailed ? 'chartMissingLibrary' : 'chartRenderUnavailable')}</div>`
        : nothing}
      ${state.loadFailed ? nothing : html`<div part="plot" ?hidden=${unavailable}>
        <canvas
          part="canvas"
          role="application"
          aria-roledescription=${state.localize('chart')}
          tabindex="0"
          aria-label=${label}
          aria-describedby=${descriptionId}
          ?data-non-interactive=${nonInteractive}
          @pointermove=${this.interaction.onSyncPointerMove}
          @focus=${this.interaction.onCanvasFocus}
          @blur=${this.interaction.onCanvasBlur}
          @keydown=${this.interaction.onCanvasKeyDown}
        ></canvas>
        <div
          part="center"
          ?data-fitted=${layout.doughnutOpening !== undefined}
          style=${styleMap(
            layout.doughnutOpening ? {
              left: `${layout.doughnutOpening.x}px`, top: `${layout.doughnutOpening.y}px`,
              maxInlineSize: `${layout.doughnutOpening.size}px`, maxBlockSize: `${layout.doughnutOpening.size}px`,
            } : layout.resolvedChartArea
              ? {
                  left: `${layout.resolvedChartArea.left + layout.resolvedChartArea.width / 2}px`,
                  top: `${layout.resolvedChartArea.top + layout.resolvedChartArea.height / 2}px`,
                }
              : { left: '50%', top: '50%' }
          )}
        >
          <slot name="center" @slotchange=${() => host.requestUpdate('canvasPresentation', null)}></slot>
        </div>
        ${host.zoomable && this.features.zoomFeatureState === 'available' && state.zoomed
          ? html`<button part="reset-zoom-button" type="button" @click=${() => state.resetZoom()}>
              ${state.localize('resetZoom')}
            </button>`
          : nothing}
      </div>`}
      ${legend}
      <p part="description" id=${descriptionId} class="sr-only">${description}</p>
      <p class="sr-only" aria-hidden="true">${state.keyboardDatumAnnouncement}</p>
      <div part="notices">
        ${state.renderSupplement()}
        ${model.spatialActive ? html`<p part="feature-warning">${state.localize('chartSpatialDensityLegend')}</p>` : nothing}
        ${model.pending ? html`<p part="feature-warning">${state.localize('loading')}</p>` : nothing}
        ${model.failed ? html`<p part="error">${state.localize('chartPreparedUnavailable')}</p>` : nothing}
        ${inputLimit ? html`<p part="limit" ?data-described=${description.includes(inputLimit)}>${inputLimit}</p>` : nothing}
        ${this.features.featureWarningMessages().map(
          (warning) => html`<p part="feature-warning">${warning}</p>`
        )}
        ${renderChartDataTruncation(surface.dataTruncationMessage())}
      </div>
      ${renderChartDataTableToggle(host.dataTableToggle && !unavailable, state.dataTableVisible,
        dataTableId, host.dataTableToggle && !unavailable ? state.localize('chartData') : '', () => state.toggleDataTable())}
      <div
        id=${dataTableId}
        part="data-table"
        ?data-visually-hidden=${!state.dataTableVisible && !unavailable}
      >
        <slot
          name="data-table"
          @slotchange=${() => host.requestUpdate('dataTableSlot', null)}
        ></slot>
        ${hasCustomDataTable ? nothing : surface.renderDataTable()}
      </div>
    `;
  }
}
