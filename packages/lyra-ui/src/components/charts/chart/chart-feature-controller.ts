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
import type { ChartPaint } from './chart-paint.js';
import type { RuntimeChart } from './chart-types.js';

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

export interface ChartFeatureHost {
  readonly isConnected: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly zoomable: boolean;
  readonly dataLabels: boolean;
  readonly stackTotals: boolean;
  readonly withoutLegend: boolean;
  readonly usesChartJs: boolean;
  readonly loading: boolean;
  readonly loadFailed: boolean;
  readonly chart?: RuntimeChart;
  chartJsModule?: ChartJsModule;
  rendererReady?: Promise<void>;
  setLoading(value: boolean): void;
  setLoadFailed(value: boolean): void;
  updateBrowserDerivedState(resolve: () => void): void;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  localize(key: 'chartZoomUnavailable' | 'chartDataLabelsUnavailable' | 'chartStackTotalsUnavailable' | 'chartAnnotationsUnavailable'): string;
  loadLibrary(withZoom: boolean): Promise<ChartJsModule | null>;
  loadZoomFeature(): Promise<ChartFeatureLoadResult<ChartPluginCapability>>;
  loadDataLabelsFeature(): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>;
  loadAnnotationFeature(): Promise<ChartFeatureLoadResult<AnnotationPlugin>>;
  discardChart(announceZoomReset: boolean, preserveZoom?: boolean): void;
  discardForPlugin(): void;
  drawIfVisible(): void;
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
    private readonly host: ChartFeatureHost,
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
    this.host.discardChart(false);
  }

  teardown(): void {
    this.unwatchAnnotationRegistration();
    this.#activeCanvasRenderer = undefined;
    this.stopRenderer();
  }

  syncRenderer(): void {
    const { host } = this;
    if (this.#activeCanvasRenderer === host.usesChartJs) return;
    this.#activeCanvasRenderer = host.usesChartJs;
    host.setLoadFailed(false);
    if (!host.usesChartJs) {
      this.stopRenderer();
      host.setLoading(false);
      return;
    }
    host.setLoading(true);
    const generation = ++this.#loadGeneration;
    if (host.zoomable) this.requestZoomFeature();
    const load = host.loadLibrary(host.zoomable);
    host.rendererReady = load.then(async (mod) => {
      // Let hydration claim the loading branch before a cached peer replaces it.
      try {
        await host.updateComplete;
      } catch {
        return;
      }
      await new Promise<void>((resolve) => host.updateBrowserDerivedState(resolve));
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
        host.measureWidth();
      }
      host.setLoading(false);
      if (!mod) {
        host.setLoadFailed(true);
        return;
      }
      host.setLoadFailed(false);
      host.chartJsModule = mod;
      this.#requestFeaturesAssignedWhileLoading();
      host.drawIfVisible();
    });
    if (this.paint.needsDataLabels) {
      this.requestDataLabelsFeature();
    }
    if (this.paint.needsAnnotations) {
      this.requestAnnotationFeature();
    }
  }

  featureWarningMessages(): string[] {
    const { host } = this;
    if (host.loading || host.loadFailed) return [];
    const messages: string[] = [];
    if (host.zoomable && this.zoomFeatureState === 'unavailable') {
      messages.push(host.localize('chartZoomUnavailable'));
    }
    if (this.dataLabelsFeatureState === 'unavailable') {
      if (host.dataLabels) messages.push(host.localize('chartDataLabelsUnavailable'));
      if (host.stackTotals) messages.push(host.localize('chartStackTotalsUnavailable'));
    }
    if (this.paint.needsAnnotations && this.annotationFeatureState === 'unavailable') {
      messages.push(host.localize('chartAnnotationsUnavailable'));
    }
    return messages;
  }

  requestZoomFeature(): void {
    const { host } = this;
    const generation = ++this.#zoomLoadGeneration;
    if (!host.zoomable) {
      this.zoomFeatureState = 'idle';
      return;
    }
    this.zoomFeatureState = 'loading';
    this.#zoomReady = host.loadZoomFeature().then((result) => {
      if (generation !== this.#zoomLoadGeneration || !host.isConnected) return;
      if (!host.zoomable) {
        this.zoomFeatureState = 'idle';
        return;
      }
      this.zoomFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#retainCore(result);
      host.drawIfVisible();
      host.requestUpdate('canvasPresentation', null);
    });
  }

  requestAnnotationFeature(): void {
    const { host } = this;
    const generation = ++this.#annotationLoadGeneration;
    if (!this.paint.needsAnnotations) {
      this.annotationFeatureState = 'idle';
      return;
    }
    this.annotationFeatureState = 'loading';
    this.#annotationReady = host.loadAnnotationFeature().then((result) => {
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
    const { host } = this;
    const generation = ++this.#dataLabelsLoadGeneration;
    if (!this.paint.needsDataLabels) {
      this.dataLabelsFeatureState = 'idle';
      return;
    }
    this.dataLabelsFeatureState = 'loading';
    this.#dataLabelsReady = host.loadDataLabelsFeature().then((result) => {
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
    if (result.kind !== 'core-unavailable' && !this.host.loading && !this.host.chartJsModule) {
      this.host.chartJsModule = result.mod;
    }
  }

  applyDataLabelsPlugin(plugin: DataLabelsPlugin | undefined): void {
    this.canvas.dataLabelsPlugin = plugin;
    let rebuilt = false;
    if (plugin && this.paint.needsDataLabels && this.host.chart) {
      this.host.discardForPlugin();
      rebuilt = true;
    }
    this.host.drawIfVisible();
    // Rebuilding resets visibility to configured defaults. Refresh aria-pressed after the asynchronous plugin load.
    if (rebuilt && !this.host.withoutLegend) this.host.requestUpdate('canvasPresentation', null);
  }

  #applyAnnotationPlugin(plugin: AnnotationPlugin | undefined): void {
    this.canvas.annotationPlugin = plugin;
    if (plugin && this.paint.needsAnnotations && this.host.chart) {
      this.host.discardForPlugin();
    }
    this.host.drawIfVisible();
  }

  // A sibling's global registration also requires per-chart initialization.
  #rebuildAfterAnnotationRegistration(): void {
    if (!this.host.chart || this.paint.needsAnnotations) return;
    this.host.discardForPlugin();
    this.host.drawIfVisible();
  }
}
