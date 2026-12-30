import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { loadChartJs, type ChartJsModule } from './chart-core-loader.js';
import { onAnnotationPluginRegistered } from './chart-annotation-registration.js';
import type {
  AnnotationPlugin,
  ChartFeatureLoadResult,
  ChartPluginCapability,
  DataLabelsPlugin,
} from './chart-feature-loader.js';
import type { ChartCanvas } from './chart-canvas.js';
import type { ChartRuntimeHostBridge, ChartRuntimeStateBridge } from './chart-runtime-bridge.js';
import type { ChartPaint } from './chart-paint.js';

export type ChartFeatureState = 'idle' | 'loading' | 'available' | 'unavailable';

const loadFeatures = /* @__PURE__ */ mapFeatureLoader(() => import('./chart-feature-loader.js'));

/** Without the feature code the core chart still draws, so only the feature counts as missing. */
async function withoutFeature(): Promise<ChartFeatureLoadResult<never>> {
  const mod = await loadChartJs();
  return mod ? { kind: 'feature-unavailable', mod } : { kind: 'core-unavailable' };
}

/** Loads Chart.js alongside the optional zoom plugin without repeating dynamic import hops once loaded. */
export function loadChartCoreWithZoom(): Promise<ChartJsModule | null> {
  const toCore = (result: ChartFeatureLoadResult<ChartPluginCapability>) =>
    result.kind === 'core-unavailable' ? null : result.mod;
  return loadFeatures.loaded
    ? loadFeatures.loaded.loadChartJsWithZoomResult().then(toCore)
    : loadFeatures().then((mod) => mod.loadChartJsWithZoomResult(), withoutFeature).then(toCore);
}

/** Loads the optional zoom feature result, returning the cached promise directly once the loader is resident. */
export function loadChartZoomFeature(): Promise<ChartFeatureLoadResult<ChartPluginCapability>> {
  return loadFeatures.loaded
    ? loadFeatures.loaded.loadChartJsWithZoomResult()
    : loadFeatures().then((mod) => mod.loadChartJsWithZoomResult(), withoutFeature);
}

/** Loads the optional data-labels feature result, returning the cached promise directly once the loader is resident. */
export function loadChartDataLabelsFeature(): Promise<ChartFeatureLoadResult<DataLabelsPlugin>> {
  return loadFeatures.loaded
    ? loadFeatures.loaded.loadChartJsWithDataLabelsResult()
    : loadFeatures().then((mod) => mod.loadChartJsWithDataLabelsResult(), withoutFeature);
}

/** Loads the optional annotation feature result, returning the cached promise directly once the loader is resident. */
export function loadChartAnnotationFeature(): Promise<ChartFeatureLoadResult<AnnotationPlugin>> {
  return loadFeatures.loaded
    ? loadFeatures.loaded.loadChartJsWithAnnotationResult()
    : loadFeatures().then((mod) => mod.loadChartJsWithAnnotationResult(), withoutFeature);
}

export interface ChartFeatureHooks {
  discardChart(announceZoomReset: boolean, preserveZoom?: boolean): void;
  discardForPlugin(): void;
  /** Reads the width the first draw needs, before a resize delivery reports it. */
  measureWidth(): void;
}

/** Coordinates optional Chart.js core and plugin peer loading for `<lr-chart>`. */
export class ChartFeatureController {
  zoomFeatureState: ChartFeatureState = 'idle';
  dataLabelsFeatureState: ChartFeatureState = 'idle';
  annotationFeatureState: ChartFeatureState = 'idle';

  #activeCanvasRenderer?: boolean;
  #loadGeneration = 0;
  #zoomLoadGeneration = 0;
  #dataLabelsLoadGeneration = 0;
  #annotationLoadGeneration = 0;
  #zoomReady?: Promise<void>;
  #dataLabelsReady?: Promise<void>;
  #annotationReady?: Promise<void>;
  #stopAnnotationRegistrationWatch?: () => void;

  constructor(
    private readonly host: ChartRuntimeHostBridge,
    private readonly state: ChartRuntimeStateBridge,
    private readonly hooks: ChartFeatureHooks,
    private readonly paint: ChartPaint,
    private readonly canvas: ChartCanvas,
  ) {}

  get activeCanvasRenderer(): boolean | undefined {
    return this.#activeCanvasRenderer;
  }

  watchAnnotationRegistration(): void {
    this.#stopAnnotationRegistrationWatch?.();
    this.#stopAnnotationRegistrationWatch = onAnnotationPluginRegistered(() =>
      this.#rebuildAfterAnnotationRegistration()
    );
  }

  unwatchAnnotationRegistration(): void {
    this.#stopAnnotationRegistrationWatch?.();
    this.#stopAnnotationRegistrationWatch = undefined;
  }

  stopRenderer(): void {
    this.#loadGeneration++;
    this.#zoomLoadGeneration++;
    this.#dataLabelsLoadGeneration++;
    this.#annotationLoadGeneration++;
    this.zoomFeatureState = 'idle';
    this.dataLabelsFeatureState = 'idle';
    this.annotationFeatureState = 'idle';
    this.hooks.discardChart(false);
    // An early visibility callback must not draw on the canvas the loading template will replace.
    this.state.chartJsModule = undefined;
  }

  teardown(): void {
    this.unwatchAnnotationRegistration();
    this.#activeCanvasRenderer = undefined;
    this.stopRenderer();
  }

  syncRenderer(): void {
    const { host, state, hooks } = this;
    if (this.#activeCanvasRenderer === state.usesChartJs) return;
    this.#activeCanvasRenderer = state.usesChartJs;
    state.loadFailed = false;
    if (!state.usesChartJs) {
      this.stopRenderer();
      state.loading = false;
      return;
    }
    state.loading = true;
    const generation = ++this.#loadGeneration;
    if (host.zoomable) this.requestZoomFeature();
    const load = state.loadLibrary(host.zoomable);
    state.rendererReady = load.then(async (mod) => {
      // Let hydration claim the loading branch before a cached peer replaces it.
      try {
        await host.updateComplete;
      } catch {
        return;
      }
      await new Promise<void>((resolve) => state.updateBrowserDerivedState(resolve));
      if (generation !== this.#loadGeneration || !host.isConnected) return;
      if (mod) {
        // A plugin attaches only to a new chart instance, so the first draw waits for the ones in use.
        this.#requestFeaturesAssignedWhileLoading();
        await Promise.allSettled([
          host.zoomable && this.#zoomReady,
          this.paint.needsDataLabels && this.#dataLabelsReady,
          this.paint.needsAnnotations && this.#annotationReady,
        ]);
        if (generation !== this.#loadGeneration || !host.isConnected) return;
        hooks.measureWidth();
      }
      state.loading = false;
      if (!mod) {
        state.loadFailed = true;
        return;
      }
      state.loadFailed = false;
      state.chartJsModule = mod;
      this.#requestFeaturesAssignedWhileLoading();
      state.drawIfVisible();
    });
    if (this.paint.needsDataLabels) {
      this.requestDataLabelsFeature();
    }
    if (this.paint.needsAnnotations) {
      this.requestAnnotationFeature();
    }
  }

  featureWarningMessages(): string[] {
    const { host, state } = this;
    if (state.loading || state.loadFailed) return [];
    const messages: string[] = [];
    if (host.zoomable && this.zoomFeatureState === 'unavailable') {
      messages.push(state.localize('chartZoomUnavailable'));
    }
    if (this.dataLabelsFeatureState === 'unavailable') {
      if (host.dataLabels) messages.push(state.localize('chartDataLabelsUnavailable'));
      if (host.stackTotals) messages.push(state.localize('chartStackTotalsUnavailable'));
    }
    if (this.paint.needsAnnotations && this.annotationFeatureState === 'unavailable') {
      messages.push(state.localize('chartAnnotationsUnavailable'));
    }
    return messages;
  }

  requestZoomFeature(): void {
    const { host, state } = this;
    const generation = ++this.#zoomLoadGeneration;
    if (!host.zoomable) {
      this.zoomFeatureState = 'idle';
      return;
    }
    this.zoomFeatureState = 'loading';
    this.#zoomReady = state.loadZoomFeature().then((result) => {
      if (generation !== this.#zoomLoadGeneration || !host.isConnected) return;
      if (!host.zoomable) {
        this.zoomFeatureState = 'idle';
        return;
      }
      this.zoomFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#retainCore(result);
      state.drawIfVisible();
      host.requestUpdate('canvasPresentation', null);
    });
  }

  requestAnnotationFeature(): void {
    const { host, state } = this;
    const generation = ++this.#annotationLoadGeneration;
    if (!this.paint.needsAnnotations) {
      this.annotationFeatureState = 'idle';
      return;
    }
    this.annotationFeatureState = 'loading';
    this.#annotationReady = state.loadAnnotationFeature().then((result) => {
      if (generation !== this.#annotationLoadGeneration || !host.isConnected) {
        return;
      }
      if (!this.paint.needsAnnotations) {
        this.annotationFeatureState = 'idle';
        return;
      }
      this.#retainCore(result);
      this.annotationFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#applyAnnotationPlugin(result.kind === 'available' ? result.plugin : undefined);
      host.requestUpdate('canvasPresentation', null);
    });
  }

  requestDataLabelsFeature(): void {
    const { host, state } = this;
    const generation = ++this.#dataLabelsLoadGeneration;
    if (!this.paint.needsDataLabels) {
      this.dataLabelsFeatureState = 'idle';
      return;
    }
    this.dataLabelsFeatureState = 'loading';
    this.#dataLabelsReady = state.loadDataLabelsFeature().then((result) => {
      if (generation !== this.#dataLabelsLoadGeneration || !host.isConnected) {
        return;
      }
      if (!this.paint.needsDataLabels) {
        this.dataLabelsFeatureState = 'idle';
        return;
      }
      this.dataLabelsFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#retainCore(result);
      this.applyDataLabelsPlugin(result.kind === 'available' ? result.plugin : undefined);
      host.requestUpdate('canvasPresentation', null);
    });
  }

  async awaitFeaturePlugins(): Promise<void> {
    await Promise.all([
      this.paint.needsAnnotations && this.#annotationReady,
      this.paint.needsDataLabels && this.#dataLabelsReady,
    ]);
  }

  #requestFeaturesAssignedWhileLoading(): void {
    if (this.host.zoomable && this.zoomFeatureState === 'idle') this.requestZoomFeature();
    if (this.paint.needsDataLabels && this.dataLabelsFeatureState === 'idle') this.requestDataLabelsFeature();
    if (this.paint.needsAnnotations && this.annotationFeatureState === 'idle') this.requestAnnotationFeature();
  }

  #retainCore(result: ChartFeatureLoadResult<ChartPluginCapability>): void {
    if (result.kind !== 'core-unavailable' && !this.state.loading && !this.state.chartJsModule) {
      this.state.chartJsModule = result.mod;
    }
  }

  applyDataLabelsPlugin(plugin: DataLabelsPlugin | undefined): void {
    this.canvas.dataLabelsPlugin = plugin;
    let rebuilt = false;
    if (plugin && this.paint.needsDataLabels && this.host.chart) {
      this.hooks.discardForPlugin();
      rebuilt = true;
    }
    this.state.drawIfVisible();
    // Rebuilding resets visibility to configured defaults. Refresh aria-pressed after the asynchronous plugin load.
    if (rebuilt && !this.host.withoutLegend) this.host.requestUpdate('canvasPresentation', null);
  }

  #applyAnnotationPlugin(plugin: AnnotationPlugin | undefined): void {
    // A chart that was drawn with this plugin has shown the new annotations already.
    if (plugin && plugin === this.canvas.annotationPlugin && this.host.chart) return;
    this.canvas.annotationPlugin = plugin;
    if (plugin && this.paint.needsAnnotations && this.host.chart) {
      this.hooks.discardForPlugin();
    }
    this.state.drawIfVisible();
  }

  // A sibling's global registration also requires per-chart initialization.
  #rebuildAfterAnnotationRegistration(): void {
    if (!this.host.chart || this.paint.needsAnnotations) return;
    this.hooks.discardForPlugin();
    this.state.drawIfVisible();
  }
}
