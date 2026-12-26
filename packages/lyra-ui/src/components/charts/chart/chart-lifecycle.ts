import type { PropertyValues, TemplateResult, nothing } from 'lit';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { ensureLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { LyraElement, LyraEmitArgs } from '../../../internal/lyra-element.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { OwnedIntersectionObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import type { ChartCanvasRuntime, ChartRuntimeStateBridge } from './chart-canvas-runtime.js';
import type { ChartJsModule } from './chart-core-loader.js';
import type { ChartHost, LyraChartEventMap, LyraChartLayoutPosition, LyraChartLegendPosition } from './chart-host.js';
import { projectChartConfiguration, projectLegendPosition, truncatedChartInputs } from './chart-input-projection.js';
import type { LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import {
  type ChartModel,
  type RuntimeChartConfiguration,
  loadChartCanvasRuntime,
  loadChartPreparedRuntime,
} from './chart-model.js';
import type { ChartPreparedController } from './chart-prepared-controller.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import { appendChartCategory } from './chart-records.js';
import type { LyraChartSnapshotOptions } from './chart-snapshot.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartStreamBuffer } from './chart-stream-buffer.js';
import { createReducedMotionWatch, syncChartHeight } from './chart-surface-shared.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import type { ChartText } from './chart-text.js';
import type { ChartTokenCache } from './chart-token-cache.js';
import type {
  LyraChartConfiguration,
  LyraChartDatasetConfiguration,
  LyraChartPlugin,
  LyraChartSeries,
} from './chart-types.js';

const chartContentKeys = new Set<PropertyKey>([
  'preparedData', 'preparedView', 'spatialView', 'viewport', 'selectedPointId', 'type',
  'sampling', 'categoryWindow', 'maxRecords', 'samplingWidth', 'labels', 'datasets', 'hiddenDatasets', 'datasetKeys', 'hiddenDatasetKeys', 'grid',
  'axes', 'size', 'indexAxis', 'legendPosition', 'min', 'max',
  'scaleType', 'annotations', 'plugins', 'autoLegendPosition', 'valueFormatter', 'y2ValueFormatter', 'formatter',
  'tooltipTitleFormatter', 'tooltipFooterFormatter', 'area', 'height', 'xLabel', 'yLabel',
  'y2Label', 'withoutZeroBaseline', 'stacked', 'stackedAxes', 'withoutAnimation', 'withoutLegend',
  'withoutTooltip', 'syncGroup', 'dataLabels', 'stackTotals', 'config', 'slottedConfig',
  'zoomable', 'zoomAxis', 'zoomLimits', 'locale', 'strings', 'loading',
  'colorScale', 'colorMin', 'colorMax', 'colorMidpoint', 'colorSteps', 'colorLabel', 'selectedPoints', 'pinnedPoints',
]);

const preparedDataKeys = new Set<PropertyKey>([
  'preparedData', 'maxRecords', 'type', 'config', 'slottedConfig', 'scaleType',
]);

const chartTableKeys = new Set<PropertyKey>([
  'preparedData', 'preparedView', 'spatialView', 'viewport', 'selectedPointId', 'datasets', 'labels', 'values', 'bins', 'binLabelFormatter', 'seriesLabel', 'config', 'slottedConfig',
  'type', 'indexAxis', 'formatter', 'valueFormatter', 'y2ValueFormatter', 'locale', 'strings', 'stacked', 'stackedAxes', 'stackTotals',
  'xLabel', 'yLabel', 'y2Label', 'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride',
  'sampling', 'categoryWindow', 'maxRecords', 'samplingWidth', 'loadFailed', LYRA_CONTEXT_UPDATE,
  'colorScale', 'colorLabel', 'selectedPoints', 'pinnedPoints',
]);

export function hasChartContentChange(changed: PropertyValues): boolean {
  for (const name of changed.keys()) {
    if (chartContentKeys.has(name)) return true;
  }
  return false;
}

export function normalizeLegendPosition(value: unknown): LyraChartLegendPosition {
  if (
    value === 'left' || value === 'top' || value === 'right' || value === 'bottom' ||
    value === 'center' || value === 'chartArea' || value === 'start' || value === 'end' || value === 'auto'
  ) {
    return value;
  }
  return projectLegendPosition(value) ?? 'top';
}

export function resolveLegendPositionForConfig(
  legendPosition: LyraChartLegendPosition,
  autoLegendPosition: 'right' | 'bottom',
  direction: 'ltr' | 'rtl',
): LyraChartLayoutPosition {
  const position = normalizeLegendPosition(legendPosition);
  if (position === 'auto') return autoLegendPosition;
  if (position === 'start') return direction === 'rtl' ? 'right' : 'left';
  if (position === 'end') return direction === 'rtl' ? 'left' : 'right';
  return position;
}

export function resolveLegendPositionForLayout(
  legendPosition: LyraChartLegendPosition,
  autoLegendPosition: 'right' | 'bottom',
  direction: 'ltr' | 'rtl',
): 'top' | 'right' | 'bottom' | 'left' {
  const position = resolveLegendPositionForConfig(legendPosition, autoLegendPosition, direction);
  return position === 'top' || position === 'right' || position === 'left' ? position : 'bottom';
}

export function collectSlottedChartConfig(slot: HTMLSlotElement): LyraChartConfiguration | undefined {
  const script = slot
    .assignedElements({ flatten: true })
    .find(
      (element): element is HTMLScriptElement =>
        element.localName === 'script' &&
        (element as HTMLScriptElement).type.trim().toLowerCase() === 'application/json',
    );
  if (!script) return undefined;
  try {
    const parsed: unknown = JSON.parse(script.textContent!);
    return projectChartConfiguration(parsed);
  } catch {
    return undefined;
  }
}

function resolveChartScaleBounds(min: number | null, max: number | null): { min?: number; max?: number } {
  const resolvedMin = min !== null && Number.isFinite(min) ? finiteNumber(min, 0) : undefined;
  const resolvedMax = max !== null && Number.isFinite(max) ? finiteNumber(max, 0) : undefined;
  return {
    ...(resolvedMin !== undefined ? { min: resolvedMin } : {}),
    ...(resolvedMax !== undefined ? { max: resolvedMax } : {}),
  };
}

interface ChartLifecycleHost extends ChartHost {
  readonly withoutLegend: boolean;
  readonly dataTableToggle: boolean;
  readonly legendPosition: LyraChartLegendPosition;
  readonly min: number | null;
  readonly max: number | null;
  readonly height: string;
}

interface ChartLifecycleState {
  readonly usesChartJs: boolean;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly effectiveLocale: string;
  readonly dataTableVisible: boolean;
  readonly hasPointDetails: boolean;
  readonly hidesRadialTickLabels: boolean;
  readonly slottedConfig: LyraChartConfiguration | undefined;
  readonly usesDefaultLibraryLoader: boolean;
  loading: boolean;
  loadFailed: boolean;
  canvasUnavailable: boolean;
  chartJsModule: ChartJsModule | undefined;
  rendererReady: Promise<void> | undefined;
  zoomed: boolean;
  visible: boolean;
  samplingWidth: number;
  keyboardDatumAnnouncement: string;
  localize(key: keyof LyraLocaleStrings): string;
  updateBrowserDerivedState(fn: () => void): void;
  emit<K extends keyof LyraChartEventMap>(name: K, ...args: LyraEmitArgs<LyraChartEventMap, K>): Event;
  requestBaseUpdate(name?: PropertyKey, oldValue?: unknown): void;
  teardownConnection(): void;
  canvas(): HTMLCanvasElement | undefined;
  spatialPlot(): ChartSpatialPlot | undefined;
  ensureSpatialPlot(): Promise<ChartSpatialPlot>;
  syncSpatialPlot(): ChartSpatialPlot | undefined;
  importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')>;
  loadLibrary(withZoom: boolean): Promise<ChartJsModule | null>;
  loadZoomFeature: ChartRuntimeStateBridge['loadZoomFeature'];
  loadDataLabelsFeature: ChartRuntimeStateBridge['loadDataLabelsFeature'];
  loadAnnotationFeature: ChartRuntimeStateBridge['loadAnnotationFeature'];
  chartContentChanged(changed: PropertyValues): boolean;
  preparedDataInput(): LyraChartPreparedData | null;
  effectiveConfig(): LyraChartConfiguration | undefined;
  canonicalHiddenDatasets(): readonly number[] | undefined;
  binColors(): readonly string[] | undefined;
  decorate(dataset: LyraChartDatasetConfiguration, type: string, forced: boolean): LyraChartDatasetConfiguration;
  palette(): string[];
  activateBin(index: number): Record<string, unknown> | undefined;
  selectSource(dataset: number, index: number): void;
  plugins(): readonly LyraChartPlugin[];
  legendPosition(): LyraChartLayoutPosition;
  legendLayoutPosition(): 'top' | 'right' | 'bottom' | 'left';
  updateAutoLegendPosition(): boolean;
  datasetVisibilityProposal(detail: LyraChartLegendVisibilityChangeDetail): LyraChartLegendVisibilityChangeDetail;
  commitDatasetVisibility(detail: LyraChartLegendVisibilityChangeDetail): void;
  summary(): string | undefined;
  dependencies(): readonly unknown[];
  renderSupplement(): TemplateResult | typeof nothing;
  toggleDataTable(): void;
  inputLimitMessage(): string;
  withStreamedTableUpdate(update: () => void): void;
  drawIfVisible(): void;
  buildConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration;
  resetZoom(): void;
  rawDatasets(): readonly LyraChartSeries[];
  setRawLabels(labels: string[]): void;
  setRawDatasets(datasets: readonly LyraChartSeries[]): void;
  replaceConfig(config: LyraChartConfiguration): void;
}

interface ChartLifecycleDeps {
  readonly element: LyraElement;
  readonly host: ChartLifecycleHost;
  readonly state: ChartLifecycleState;
  readonly model: ChartModel;
  readonly text: ChartText;
  readonly canvasTokens: ChartTokenCache;
  readonly announcements: AnnouncementSinkController;
  readonly chartSync: LazyChartSyncController;
}

/** Coordinates `<lr-chart>` runtime loading, observers, streaming buffers, and update lifecycle. */
export class ChartLifecycleController {
  readonly #element: LyraElement;
  readonly #host: ChartLifecycleHost;
  readonly #state: ChartLifecycleState;
  readonly #model: ChartModel;
  readonly #text: ChartText;
  readonly #canvasTokens: ChartTokenCache;
  readonly #announcements: AnnouncementSinkController;
  readonly #chartSync: LazyChartSyncController;

  #canvasRuntime?: ChartCanvasRuntime;
  #canvasRuntimeLoad?: Promise<void>;
  #preparedController?: ChartPreparedController;
  #preparedRuntimeLoad?: Promise<void>;
  /** Whether the last attempt to fetch the prepared-data code failed. The next host update retries. */
  preparedLoadFailed = false;

  #streamBuffer?: ChartStreamBuffer;
  readonly #streamFrame: OwnedFrame;

  readonly #intersectionObserver: OwnedIntersectionObserver;
  readonly reducedMotionWatch: ReturnType<typeof createReducedMotionWatch>;
  readonly #resizeObserver: OwnedResizeObserver;
  readonly resizeDraw: OwnedFrame;
  lastObservedInlineSize?: number;
  #chartJsObserversArmed = false;
  #resizeObserverArmed = false;

  readonly #detached: DeferredTeardown;
  #lastDataTruncationAnnouncement = '';
  #isMounting = true;
  #announcedFeatureWarnings = new Set<string>();
  #lastDrawnDirection?: 'ltr' | 'rtl';
  #lastDrawnLocale?: string;

  constructor(deps: ChartLifecycleDeps) {
    this.#element = deps.element;
    this.#host = deps.host;
    this.#state = deps.state;
    this.#model = deps.model;
    this.#text = deps.text;
    this.#canvasTokens = deps.canvasTokens;
    this.#announcements = deps.announcements;
    this.#chartSync = deps.chartSync;

    this.#streamFrame = new OwnedFrame(this.#element);
    this.resizeDraw = new OwnedFrame(this.#element);
    this.reducedMotionWatch = createReducedMotionWatch(this.#element, () => this.#state.drawIfVisible());
    this.#detached = new DeferredTeardown(() => this.#state.teardownConnection());

    this.#intersectionObserver = new OwnedIntersectionObserver(this.#element, (entries) => {
      const wasVisible = this.#state.visible;
      this.#state.visible = entries.at(-1)?.isIntersecting ?? true;
      if (this.#state.visible && !wasVisible) this.#state.drawIfVisible();
    });

    this.#resizeObserver = new OwnedResizeObserver(this.#element, (entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? this.#host.getBoundingClientRect().width;
      if (
        Number.isFinite(width) &&
        this.lastObservedInlineSize !== undefined &&
        Math.abs(width - this.lastObservedInlineSize) < 0.5
      ) {
        return;
      }
      this.lastObservedInlineSize = width;
      const ownerWindow = this.#canvasRuntime ? this.#canvasRuntime.paint.ownerWindow : this.#host.ownerDocument?.defaultView;
      if (!ownerWindow || this.resizeDraw.pending) return;
      this.resizeDraw.schedule(() => {
        if (this.#syncSamplingWidth()) {
          if (normalizeLegendPosition(this.#host.legendPosition) === 'auto') this.#state.updateAutoLegendPosition();
          return;
        }
        if (normalizeLegendPosition(this.#host.legendPosition) === 'auto' && this.#state.updateAutoLegendPosition()) return;
        this.#state.drawIfVisible();
      });
    });
  }

  get canvasRuntime(): ChartCanvasRuntime | undefined {
    return this.#canvasRuntime;
  }

  get streamBuffer(): ChartStreamBuffer | undefined {
    return this.#streamBuffer;
  }

  withCanvasRuntime<T>(run: (rt: NonNullable<typeof loadChartCanvasRuntime.loaded>) => Promise<T>): Promise<T> {
    return loadChartCanvasRuntime.loaded ? run(loadChartCanvasRuntime.loaded) : loadChartCanvasRuntime().then(run);
  }

  getCanvasRuntime(): ChartCanvasRuntime | undefined {
    if (this.#canvasRuntime) return this.#canvasRuntime;
    const mod = loadChartCanvasRuntime.loaded;
    if (!mod) return undefined;
    const host = this.#host;
    const state = this.#state;
    const announcements = this.#announcements;
    return this.#canvasRuntime = mod.createChartCanvasRuntime({
      element: this.#element,
      host,
      model: this.#model,
      text: this.#text,
      canvasTokens: this.#canvasTokens,
      chartSync: this.#chartSync,
      getSpatialPlot: () => state.spatialPlot(),
      getPrepared: () => this.getPreparedController(),
      formatPreparedSummary: () => loadChartPreparedRuntime.loaded?.formatPreparedSeriesSummary,
      emit: state.emit,
      state: {
        get usesChartJs() { return state.usesChartJs; },
        get effectiveDirection() { return state.effectiveDirection; },
        get effectiveLocale() { return state.effectiveLocale; },
        get zoomed() { return state.zoomed; },
        localize: state.localize,
        updateBrowserDerivedState: (fn) => state.updateBrowserDerivedState(fn),
        get loading() { return state.loading; },
        set loading(value) { state.loading = value; },
        get loadFailed() { return state.loadFailed; },
        set loadFailed(value) { state.loadFailed = value; },
        get canvasUnavailable() { return state.canvasUnavailable; },
        set canvasUnavailable(value) { state.canvasUnavailable = value; },
        get chart() { return host.chart; },
        set chart(value) { host.chart = value; },
        get chartJsModule() { return state.chartJsModule; },
        set chartJsModule(value) { state.chartJsModule = value; },
        get rendererReady() { return state.rendererReady; },
        set rendererReady(value) { state.rendererReady = value; },
        get dataTableVisible() { return state.dataTableVisible; },
        get keyboardDatumAnnouncement() { return state.keyboardDatumAnnouncement; },
        get visible() { return state.visible; },
        get samplingWidth() { return state.samplingWidth; },
        get hasPointDetails() { return state.hasPointDetails; },
        get hidesRadialTickLabels() { return state.hidesRadialTickLabels; },
        setZoomed: (value) => { state.zoomed = value; },
        binColors: () => state.binColors(),
        decorate: (dataset, type, forced) => state.decorate(dataset, type, forced),
        palette: () => state.palette(),
        scaleBounds: () => resolveChartScaleBounds(host.min, host.max),
        activateBin: (index) => state.activateBin(index),
        selectSource: (dataset, index) => state.selectSource(dataset, index),
        announce: (value) => { state.keyboardDatumAnnouncement = value; },
        canvas: () => state.canvas(),
        plugins: () => state.plugins(),
        legendPosition: () => state.legendPosition(),
        legendLayoutPosition: () => state.legendLayoutPosition(),
        datasetVisibilityProposal: (detail) => state.datasetVisibilityProposal(detail),
        commitDatasetVisibility: (detail) => state.commitDatasetVisibility(detail),
        summary: () => state.summary(),
        dependencies: () => state.dependencies(),
        loadLibrary: (withZoom) => state.loadLibrary(withZoom),
        loadZoomFeature: () => state.loadZoomFeature(),
        loadDataLabelsFeature: () => state.loadDataLabelsFeature(),
        loadAnnotationFeature: () => state.loadAnnotationFeature(),
        drawIfVisible: () => state.drawIfVisible(),
        measureWidth: () => this.#measureWidth(),
        preparedDataInput: () => state.preparedDataInput(),
        effectiveConfig: () => state.effectiveConfig(),
        canonicalHiddenDatasets: () => state.canonicalHiddenDatasets(),
        buildConfig: (snapshotCanvas) => state.buildConfig(snapshotCanvas),
        announceUnavailable: () => announcements.announceAssertive(state.localize('chartRenderUnavailable')),
        resetZoom: () => state.resetZoom(),
        toggleDataTable: () => state.toggleDataTable(),
        inputLimitMessage: () => state.inputLimitMessage(),
        renderSupplement: () => state.renderSupplement(),
        withStreamedTableUpdate: (update) => state.withStreamedTableUpdate(update),
      },
    });
  }

  requireCanvasRuntime(): ChartCanvasRuntime {
    const runtime = this.getCanvasRuntime();
    if (!runtime) throw new Error('Chart canvas runtime is not loaded yet.');
    return runtime;
  }

  private importCoreLoader(): Promise<typeof import('./chart-core-loader.js')> {
    return import('./chart-core-loader.js');
  }

  ensureCanvasRuntime(): void {
    const existing = this.getCanvasRuntime();
    if (existing) {
      existing.features.syncRenderer();
      return;
    }
    if (this.#canvasRuntimeLoad) return;
    if (this.#state.usesDefaultLibraryLoader) {
      // Download Chart.js in parallel with the lazy canvas runtime so there is no waterfall.
      void this.importCoreLoader().then((mod) => mod.loadChartJs(), () => undefined);
    }
    const pending = loadChartCanvasRuntime()
      .then(() => {
        if (!this.#host.isConnected || !this.#state.usesChartJs) return;
        this.getCanvasRuntime()?.features.syncRenderer();
        // A spatial source also fails while this code is missing, so it gets another attempt.
        if (this.#preparedController?.preparedInvalid) this.#model.dirty = true;
        this.#host.requestUpdate('canvasRuntime', null);
      }, () => {
        if (!this.#host.isConnected || !this.#state.usesChartJs) return;
        this.#state.loading = false;
        this.#state.loadFailed = true;
      })
      .finally(() => {
        if (this.#canvasRuntimeLoad === pending) this.#canvasRuntimeLoad = undefined;
      });
    this.#canvasRuntimeLoad = pending;
  }

  getPreparedController(): ChartPreparedController | undefined {
    if (this.#preparedController) return this.#preparedController;
    const mod = loadChartPreparedRuntime.loaded;
    if (!mod) return undefined;
    const state = this.#state;
    const announcements = this.#announcements;
    return this.#preparedController = mod.createChartPreparedController(
      this.#element,
      this.#host,
      {
        get rendererReady() { return state.rendererReady; },
        get effectiveLocale() { return state.effectiveLocale; },
        preparedDataInput: () => state.preparedDataInput(),
        canonicalHiddenDatasets: () => state.canonicalHiddenDatasets(),
        importSpatialTools: () => state.importSpatialTools(),
        ensureSpatialPlot: () => state.ensureSpatialPlot(),
        syncSpatialPlot: () => state.syncSpatialPlot(),
        canvasElement: () => state.canvas(),
        requestBaseUpdate: (name, oldValue) => state.requestBaseUpdate(name, oldValue),
        announcePreparedUnavailable: () => announcements.announceAssertive(state.localize('chartPreparedUnavailable')),
      },
      this.#model,
      () => state.spatialPlot(),
      () => this.#canvasRuntime?.surface,
      announcements,
    );
  }

  /** Whether prepared data is supplied that cannot be shown: its code is not there, or refused it. */
  get preparedUnavailable(): boolean {
    return this.#state.preparedDataInput() !== null && this.getPreparedController()?.preparedInvalid !== false;
  }

  /** Prepared data replaces the ordinary inputs from its assignment on, also while its code is
   *  loading or could not be loaded: until then the chart has no data, never the preceding data. */
  syncPreparedModel(): void {
    const active = this.#state.preparedDataInput() !== null;
    if (!active && !this.#model.preparedActive) return;
    const prepared = this.getPreparedController();
    if (prepared) prepared.refreshPreparedModel();
    else this.#model.preparedActive = active;
  }

  ensurePreparedRuntime(): void {
    if (this.getPreparedController() || this.#preparedRuntimeLoad) return;
    const pending = loadChartPreparedRuntime()
      .then(() => {
        this.preparedLoadFailed = false;
        if (!this.#host.isConnected) return;
        this.#model.dirty = true;
        this.#host.requestUpdate('preparedRuntime', null);
      }, () => {
        if (!this.#host.isConnected || this.preparedLoadFailed) return;
        this.preparedLoadFailed = true;
        this.#host.requestUpdate('preparedRuntime', null);
        this.#announcements.announceAssertive(this.#state.localize('chartPreparedUnavailable'));
      })
      .finally(() => {
        if (this.#preparedRuntimeLoad === pending) this.#preparedRuntimeLoad = undefined;
      });
    this.#preparedRuntimeLoad = pending;
  }

  revealSourcePoint(ref: LyraSeriesPointRef | string): Promise<boolean> {
    if (!this.#host.isConnected) return Promise.resolve(false);
    const ready = this.getPreparedController();
    if (ready) return ready.revealSourcePoint(ref);
    return loadChartPreparedRuntime().then(() => {
      if (!this.#host.isConnected) return false;
      return this.getPreparedController()!.revealSourcePoint(ref);
    }, () => false);
  }

  materializeAndClearStreamBuffer(keepLabels: boolean, keepDatasets: boolean): void {
    this.#streamFrame.cancel();
    const buffer = this.#streamBuffer;
    if (!buffer) return;
    if (keepLabels) {
      this.#state.setRawLabels(buffer.materializeLabels() as string[]);
    }
    if (keepDatasets) {
      this.#state.setRawDatasets(buffer.materializeDatasets());
    }
    this.#streamBuffer = undefined;
  }

  #flushStreamBuffer(): void {
    this.requireCanvasRuntime().flushStreamBuffer(this.#streamBuffer!);
  }

  appendData(label: string, values: (number | null)[], maxPoints: number): void {
    if (this.#state.preparedDataInput() !== null) return;
    const runtimeMod = loadChartCanvasRuntime.loaded;
    const streamCapacity =
      this.#streamBuffer && !this.#model.hasExplicitConfigData() && !this.#model.spatialActive && !this.#model.preparedActive
        ? (Number.isFinite(maxPoints) && Math.floor(maxPoints) > 0
            ? Math.min(Math.floor(maxPoints), 10_000)
            : 0)
        : runtimeMod ? runtimeMod.canUseChartStreamBuffer(this.#host, this.#model, maxPoints) : 0;
    if (streamCapacity > 0 && runtimeMod) {
      let buffer = this.#streamBuffer;
      if (!buffer) {
        buffer = new runtimeMod.ChartStreamBuffer(streamCapacity, this.#model.canonicalLabels(), this.#state.rawDatasets());
        this.#streamBuffer = buffer;
      } else if (buffer.capacity !== streamCapacity) {
        buffer = buffer.resize(streamCapacity);
        this.#streamBuffer = buffer;
      }
      buffer.push(label, values);
      if (this.#host.isConnected && !this.#streamFrame.pending) {
        this.#streamFrame.schedule(() => this.#flushStreamBuffer());
      }
      return;
    }
    this.materializeAndClearStreamBuffer(true, true);
    this.#state.withStreamedTableUpdate(() => {
      const next = appendChartCategory(this.#host, this.#model, label, values, maxPoints);
      if (next) this.#state.replaceConfig(next);
    });
  }

  discardChart(announceZoomReset: boolean, preserveZoom = false): void {
    const runtime = this.#canvasRuntime;
    if (runtime) {
      runtime.canvasRenderer.discardChart(announceZoomReset, preserveZoom);
      return;
    }
    this.#host.chart = undefined;
    if (preserveZoom || !this.#state.zoomed) return;
    this.#state.zoomed = false;
    if (announceZoomReset) this.#state.emit('lr-zoom', { zoomed: false });
  }

  #syncSamplingWidth(): boolean {
    const width = Number.isFinite(this.lastObservedInlineSize) ? Math.max(0, Math.floor(this.lastObservedInlineSize!)) : 0;
    if (width === this.#state.samplingWidth) return false;
    this.#state.samplingWidth = width;
    return true;
  }

  /** The observer then skips its first delivery, which would redraw the same chart. */
  #measureWidth(): void {
    this.resizeDraw.cancel();
    this.lastObservedInlineSize ??= this.#host.getBoundingClientRect().width;
    this.#syncSamplingWidth();
    if (normalizeLegendPosition(this.#host.legendPosition) === 'auto') this.#state.updateAutoLegendPosition();
  }

  #syncObservers(): void {
    const needsChartJs = this.#state.usesChartJs;
    const needsAutoLegend = normalizeLegendPosition(this.#host.legendPosition) === 'auto';
    if (needsChartJs && !this.#chartJsObserversArmed) {
      this.#chartJsObserversArmed = true;
      this.getCanvasRuntime()?.features.watchAnnotationRegistration();
      this.#state.visible = !this.#host.ownerDocument?.defaultView?.IntersectionObserver;
      this.reducedMotionWatch.arm();
      this.#intersectionObserver.observe(this.#element);
      if (!this.#intersectionObserver.active) this.#state.visible = true;
    } else if (!needsChartJs && this.#chartJsObserversArmed) {
      this.#chartJsObserversArmed = false;
      this.#canvasRuntime?.features.unwatchAnnotationRegistration();
      this.#intersectionObserver.clear();
      this.reducedMotionWatch.disarm();
      this.#state.visible = true;
    } else if (!needsChartJs) {
      this.#state.visible = true;
    }
    const needsResize = needsChartJs || needsAutoLegend;
    if (needsResize && !this.#resizeObserverArmed) {
      this.#resizeObserverArmed = true;
      this.#resizeObserver.observe(this.#element);
    } else if (!needsResize && this.#resizeObserverArmed) {
      this.#resizeObserverArmed = false;
      this.#resizeObserver.clear();
      this.resizeDraw.cancel();
      this.lastObservedInlineSize = undefined;
    }
    if (needsAutoLegend) this.#state.updateAutoLegendPosition();
  }

  connected(): void {
    if (this.#detached.cancel()) {
      if (this.#state.usesChartJs) {
        const runtime = this.getCanvasRuntime();
        if (runtime) {
          this.#chartSync.update(
            this.#host.syncGroup,
            typeof this.#host.syncGroup === 'string' && this.#host.syncGroup.trim() !== '' && runtime.interaction.syncCompatible(),
          );
        }
      }
      return;
    }
    this.#model.dirty = true;
    this.#syncObservers();
    if (this.#state.usesChartJs) this.ensureCanvasRuntime();
    else this.#canvasRuntime?.features.syncRenderer();
  }

  disconnected(): void {
    this.#canvasRuntime?.canvasRenderer.snapshots.disconnect();
    this.#detached.schedule();
  }

  teardown(): void {
    this.#canvasRuntime?.canvasRenderer.clearPreparedSettle();
    this.materializeAndClearStreamBuffer(true, true);
    this.#preparedController?.teardown();
    this.#chartSync.disconnect();
    if (this.#canvasRuntime) {
      this.#canvasRuntime.surface.cancelDeferredTable?.();
      this.#canvasRuntime.surface.cancelDeferredTable = undefined;
      this.#canvasRuntime.surface.deferredTableRows = undefined;
    }
    this.#lastDataTruncationAnnouncement = '';
    this.#isMounting = true;
    this.preparedLoadFailed = false;
    this.#announcedFeatureWarnings.clear();
    this.#resizeObserver.clear();
    this.#resizeObserverArmed = false;
    this.resizeDraw.cancel();
    this.lastObservedInlineSize = undefined;
    if (this.#canvasRuntime) {
      this.#canvasRuntime.features.teardown();
      this.#canvasRuntime.canvasRenderer.builtPlugins = [];
    }
    this.#intersectionObserver.clear();
    this.#chartJsObserversArmed = false;
    this.#state.visible = true;
    this.reducedMotionWatch.disarm();
  }

  beforeAdopted(): void {
    this.#detached.flush();
    this.#preparedController?.adopted();
    this.#chartSync.disconnect();
    this.#canvasTokens.clear();
  }

  afterAdopted(): void {
    this.#announcements.adopted();
    this.#host.requestUpdate();
    this.reducedMotionWatch.disarm();
    if (this.#host.isConnected && this.#chartJsObserversArmed) this.reducedMotionWatch.arm();
  }

  shouldUpdate(changed: PropertyValues): boolean {
    const directEligible =
      this.#state.visible &&
      !this.#isMounting &&
      this.#lastDrawnDirection === this.#state.effectiveDirection &&
      this.#lastDrawnLocale === this.#state.effectiveLocale;
    if (changed.size === 1 && changed.has('preparedData') && this.#canvasRuntime?.canvasRenderer.tryDirectPreparedUpdate(directEligible)) {
      return false;
    }
    this.#canvasRuntime?.canvasRenderer.clearPreparedSettle();
    return true;
  }

  willUpdate(changed: PropertyValues): void {
    const model = this.#model;
    const runtime = this.getCanvasRuntime();
    if (this.#host.isConnected) {
      if (this.#state.usesChartJs) {
        if (!runtime) this.ensureCanvasRuntime();
        else runtime.features.syncRenderer();
      } else if (runtime?.features.activeCanvasRenderer !== undefined) {
        runtime.features.syncRenderer();
      }
      if (changed.has('legendPosition') || this.#chartJsObserversArmed !== this.#state.usesChartJs) {
        this.#syncObservers();
      }
    }
    this.syncPreparedModel();
    if (model.preparedActive) this.ensurePreparedRuntime();
    if (this.#state.zoomed && ((!this.#host.zoomable && !model.spatialActive) || changed.has('zoomAxis') || changed.has('zoomLimits'))) {
      this.#state.resetZoom();
    }
    if (model.categoryWindow && (!this.#host.zoomable || this.#state.preparedDataInput() !== null || model.spatialActive ||
        model.type() !== runtime?.canvasRenderer.builtType || model.categoryAxis() !== 'x' ||
        model.categoryWindow.startIndex >= model.dataTableSample().rowCount || model.zoomMode === 'y' || changed.has('sampling') || changed.has('plugins'))) {
      runtime?.layout.setCategoryWindow();
      this.#state.zoomed = false;
      this.#state.emit('lr-zoom', { zoomed: false });
    }
    if (model.spatialActive) {
      this.#state.zoomed = this.#host.viewport !== null;
      return;
    }
    if (!this.#state.zoomed) return;
    if (model.type() !== runtime?.canvasRenderer.builtType) {
      this.#state.zoomed = false;
      this.#state.emit('lr-zoom', { zoomed: false });
    }
  }

  getUpdateComplete(base: Promise<boolean>, awaitNext: () => Promise<boolean>): Promise<boolean> {
    const needsCanvas = this.#state.usesChartJs && loadChartCanvasRuntime.loaded === undefined;
    const needsPrepared = this.#state.preparedDataInput() !== null && loadChartPreparedRuntime.loaded === undefined;
    if (!this.#canvasRuntimeLoad && !this.#preparedRuntimeLoad && !needsCanvas && !needsPrepared) return base;
    return (async () => {
      let complete = await base;
      while (this.#canvasRuntimeLoad || this.#preparedRuntimeLoad) {
        await Promise.all([this.#canvasRuntimeLoad, this.#preparedRuntimeLoad]);
        complete = await awaitNext();
      }
      return complete;
    })();
  }

  updated(changed: PropertyValues): void {
    const host = this.#host;
    const state = this.#state;
    const model = this.#model;
    if (state.loading && state.usesChartJs) ensureLazyChildren(this.#element, 'chart');
    const appliedVisibility = model.appliedLegendVisibility;
    model.appliedLegendVisibility = undefined;
    if (!host.isConnected) return;
    const runtime = this.getCanvasRuntime();
    if (runtime && this.#chartJsObserversArmed) runtime.features.watchAnnotationRegistration();
    let canvasChanges = changed;
    if (
      (changed.has('hiddenDatasets') || changed.has('hiddenDatasetKeys')) && appliedVisibility !== undefined &&
      appliedVisibility.chart === host.chart &&
      appliedVisibility.hidden === state.canonicalHiddenDatasets()
    ) {
      canvasChanges = new Map(changed);
      canvasChanges.delete('hiddenDatasets');
      canvasChanges.delete('hiddenDatasetKeys');
    }
    const contentChanged = model.changed || state.chartContentChanged(canvasChanges);
    model.changed = false;
    const categoryVisibilityChanged = changed.has('hiddenDatums') || changed.has('datumKeys') || changed.has('hiddenDatumKeys');
    const syncDataChanged = contentChanged || changed.has('hiddenDatasets') || changed.has('hiddenDatasetKeys') || categoryVisibilityChanged;
    if (runtime) {
      this.#chartSync.update(
        host.syncGroup,
        typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '' && runtime.interaction.syncCompatible(),
        syncDataChanged,
      );
    }
    const wasMounting = this.#isMounting;
    this.#isMounting = false;
    this.#preparedController?.announceTransitions(wasMounting, () => state.localize('chartPreparedUnavailable'));

    if (changed.has('keyboardDatumAnnouncement') && changed.get('keyboardDatumAnnouncement') !== undefined && state.keyboardDatumAnnouncement !== '') {
      this.#announcements.announcePolite(state.keyboardDatumAnnouncement);
    }
    if (changed.has('loadFailed') && changed.get('loadFailed') !== undefined && state.loadFailed) {
      this.#announcements.announceAssertive(state.localize(runtime ? 'chartMissingLibrary' : 'chartRenderUnavailable'));
    }
    const inputLimit = state.inputLimitMessage();
    const sampling = runtime?.surface.dataTruncationMessage() ?? '';
    const dataTruncation = inputLimit && sampling
      ? [inputLimit, sampling].join(state.localize('chartSummarySeparator'))
      : inputLimit || sampling;
    if (wasMounting) this.#lastDataTruncationAnnouncement = dataTruncation;
    if (!state.loading && !state.loadFailed && runtime) {
      const featureWarnings = runtime.features.featureWarningMessages();
      for (const warning of featureWarnings) {
        if (!this.#announcedFeatureWarnings.has(warning)) this.#announcements.announceAssertive(warning);
      }
      this.#announcedFeatureWarnings = new Set(featureWarnings);
      if (!wasMounting && dataTruncation !== this.#lastDataTruncationAnnouncement) {
        this.#lastDataTruncationAnnouncement = dataTruncation;
        if (dataTruncation) this.#announcements.announcePolite(dataTruncation);
      }
    }

    const busy = String(state.loading || model.pending);
    if (host.getAttribute('aria-busy') !== busy) host.setAttribute('aria-busy', busy);
    if (changed.has('height')) syncChartHeight(host, host.height);
    if (state.loading || !state.usesChartJs || !runtime) return;

    if (changed.has('zoomable')) runtime.features.requestZoomFeature();
    if (changed.has('dataLabels') || changed.has('stackTotals')) runtime.features.requestDataLabelsFeature();
    if (changed.has('annotations')) runtime.features.requestAnnotationFeature();
    if (!state.visible) return;
    const effectiveDirection = state.effectiveDirection;
    const effectiveLocale = state.effectiveLocale;
    const contextChanged =
      (this.#lastDrawnDirection !== undefined && this.#lastDrawnDirection !== effectiveDirection) ||
      (this.#lastDrawnLocale !== undefined && this.#lastDrawnLocale !== effectiveLocale);
    this.#lastDrawnDirection = effectiveDirection;
    this.#lastDrawnLocale = effectiveLocale;
    if (!contentChanged && !contextChanged) {
      if (categoryVisibilityChanged && state.visible) {
        runtime.canvasRenderer.withCanvasRenderer(() => { if (model.applyDatumVisibility()) host.chart?.update('none'); });
      }
      return;
    }
    state.drawIfVisible();
  }

  requestUpdateInvalidation(key: PropertyKey | undefined): void {
    const model = this.#model;
    const surface = this.#canvasRuntime?.surface;
    if (key === undefined || preparedDataKeys.has(key)) {
      if (this.#preparedController) this.#preparedController.invalidateForDataChange();
      else model.dirty = true;
      if (surface) surface.descriptionMemo = surface.legendMemo = undefined;
    }
    if (model.spatialActive && model.spatial) {
      if (key === 'viewport') model.spatial.configure(this.#host.viewport, normalizeChartRecordLimit(this.#host.maxRecords));
      if (key === 'selectedPointId') model.spatial.setSelected(this.#host.selectedPointId);
    }
    if (key === 'datasetKeys' || key === 'datumKeys' || key === 'hiddenDatasetKeys' || key === 'hiddenDatumKeys' ||
        key === 'hiddenDatums' || key === 'hiddenDatasets') model.legendDataGeneration = {};
    if (key === undefined || key === LYRA_CONTEXT_UPDATE) {
      if (surface) surface.descriptionMemo = surface.legendMemo = undefined;
    }
    if (key === undefined || chartTableKeys.has(key)) {
      model.legendDataGeneration = {};
      if (surface) {
        surface.dataTableRows = undefined;
        if (!surface.streamingTableUpdate || this.#state.dataTableVisible || this.#state.canvasUnavailable) {
          surface.clearDeferredTable();
        }
      }
    }
  }

  drawIfVisible(): void {
    if (!this.#host.isConnected || !this.#state.visible || !this.#state.usesChartJs) return;
    this.getCanvasRuntime()?.canvasRenderer.draw();
  }

  async snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    if (!this.#host.isConnected) {
      throw new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');
    }
    await loadChartCanvasRuntime();
    if (!this.#host.isConnected) {
      throw new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');
    }
    return this.requireCanvasRuntime().canvasRenderer.snapshotPng(this.#host, options);
  }

  resetZoom(): void {
    const hadFocus = shadowFocusTarget(this.#host)?.matches?.('[part="reset-zoom-button"]') === true;
    const runtime = this.#canvasRuntime;
    runtime?.layout.setCategoryWindow();
    if (this.#model.spatialActive) this.#host.viewport = null;
    if (runtime) runtime.layout.suppressZoomComplete = true;
    try {
      (this.#host.chart as unknown as { resetZoom?: () => void })?.resetZoom?.();
    } finally {
      if (runtime) runtime.layout.suppressZoomComplete = false;
    }
    this.#state.zoomed = false;
    if (hadFocus) void this.#host.updateComplete.then(() => restoreComposedFocus(this.#host, true, this.#state.canvas()));
    this.#state.emit('lr-zoom', { zoomed: false });
  }

  inputLimitMessage(): string {
    if (this.#model.preparedActive) return '';
    this.#model.canonicalLabels();
    const values = [this.#host.labels, this.#host.datasets, this.#host.config ?? this.#state.slottedConfig];
    return values.some((value) => typeof value === 'object' && value !== null && truncatedChartInputs.has(value))
      ? this.#state.localize('chartInputLimit')
      : '';
  }

  withStreamedTableUpdate(update: () => void): void {
    const surface = this.#canvasRuntime?.surface;
    if (!surface) { update(); return; }
    surface.deferStreamedTable();
    surface.streamingTableUpdate = true;
    try { update(); } finally { surface.streamingTableUpdate = false; }
  }
}
