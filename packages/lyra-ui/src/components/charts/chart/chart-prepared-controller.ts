import type { LyraElement } from '../../../internal/lyra-element.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SourceRequestController } from '../../../internal/source-request-controller.js';
import type { LyraSpatialBounds, LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { formatPreparedSeriesSummary, prepareChartModel, type LyraChartPreparedData } from './chart-prepared-data.js';
export { formatPreparedSeriesSummary };
import { revealSeriesPoint } from './chart-prepared-reveal.js';
import type { ChartModel } from './chart-model.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartSurface } from './chart-surface.js';
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import type { LyraChartScaleType } from './chart-host.js';

let spatialTools: typeof import('./chart-spatial-data.js') | undefined;

export function loadedSpatialTools(): typeof import('./chart-spatial-data.js') {
  return spatialTools!;
}

export interface ChartPreparedPublicHost {
  readonly isConnected: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly ownerDocument: Document;
  readonly renderRoot: HTMLElement | DocumentFragment;
  viewport: LyraSpatialBounds | null;
  readonly selectedPointId: string;
  readonly maxRecords: number;
  readonly scaleType: LyraChartScaleType;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface ChartPreparedHooks {
  readonly rendererReady?: Promise<void>;
  readonly effectiveLocale: string;
  preparedDataInput(): LyraChartPreparedData | null;
  canonicalHiddenDatasets(): readonly number[] | undefined;
  importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')>;
  ensureSpatialPlot(): Promise<ChartSpatialPlot>;
  syncSpatialPlot(): ChartSpatialPlot | undefined;
  canvasElement(): HTMLCanvasElement | undefined;
  requestBaseUpdate(name?: PropertyKey, oldValue?: unknown): void;
  announcePreparedUnavailable(): void;
}

export interface ChartPreparedHost extends ChartPreparedPublicHost, ChartPreparedHooks {}

export function createChartPreparedController(
  element: LyraElement,
  publicHost: ChartPreparedPublicHost,
  hooks: ChartPreparedHooks,
  model: ChartModel,
  spatialPlot: () => ChartSpatialPlot | undefined,
  surface: () => ChartSurface | undefined,
  announcements: AnnouncementSinkController,
): ChartPreparedController {
  const host: ChartPreparedHost = {
    get isConnected() { return publicHost.isConnected; },
    get updateComplete() { return publicHost.updateComplete; },
    get ownerDocument() { return publicHost.ownerDocument; },
    get renderRoot() { return publicHost.renderRoot; },
    get viewport() { return publicHost.viewport; },
    set viewport(value) { publicHost.viewport = value; },
    get selectedPointId() { return publicHost.selectedPointId; },
    get maxRecords() { return publicHost.maxRecords; },
    get scaleType() { return publicHost.scaleType; },
    requestUpdate: (name, oldValue) => publicHost.requestUpdate(name, oldValue),
    get rendererReady() { return hooks.rendererReady; },
    get effectiveLocale() { return hooks.effectiveLocale; },
    preparedDataInput: () => hooks.preparedDataInput(),
    canonicalHiddenDatasets: () => hooks.canonicalHiddenDatasets(),
    importSpatialTools: () => hooks.importSpatialTools(),
    ensureSpatialPlot: () => hooks.ensureSpatialPlot(),
    syncSpatialPlot: () => hooks.syncSpatialPlot(),
    canvasElement: () => hooks.canvasElement(),
    requestBaseUpdate: (name, oldValue) => hooks.requestBaseUpdate(name, oldValue),
    announcePreparedUnavailable: () => hooks.announcePreparedUnavailable(),
  };
  return new ChartPreparedController(element, host, model, spatialPlot, surface, announcements);
}

/** Coordinates prepared-data models, spatial sources, and point reveal requests for `<lr-chart>`. */
export class ChartPreparedController {
  preparedInvalid = false;
  announcedPreparedInvalid = false;
  announcedPreparedRequestFailed = false;
  spatialImport?: Promise<void>;

  readonly requests: SourceRequestController<'point'>;
  readonly #spatialWaiters = new Set<() => void>();
  #spatialRevealToken?: (result: false) => void;

  constructor(
    private readonly element: LyraElement,
    private readonly host: ChartPreparedHost,
    private readonly model: ChartModel,
    private readonly spatialPlot: () => ChartSpatialPlot | undefined,
    private readonly surface: () => ChartSurface | undefined,
    private readonly announcements: AnnouncementSinkController,
  ) {
    this.requests = new SourceRequestController(element, {
      channels: ['point'] as const,
      onReset: () => { this.model.pending = false; },
      deferDisconnect: true,
    });
  }

  wakeSpatialWaiters(): void {
    for (const resolve of this.#spatialWaiters) resolve();
    this.#spatialWaiters.clear();
  }

  invalidateSpatialReveal(): void {
    this.#spatialRevealToken?.(false);
    this.#spatialRevealToken = undefined;
    this.wakeSpatialWaiters();
  }

  async awaitSpatialReady(): Promise<void> {
    if (this.spatialImport) {
      await this.spatialImport;
      await this.host.updateComplete;
    }
    if (this.model.spatialActive && this.model.spatial.loading) {
      await new Promise<void>(resolve => this.#spatialWaiters.add(resolve));
    }
  }

  teardown(): void {
    this.model.preparedGeneration = {};
    this.invalidateSpatialReveal();
    this.model.spatial?.reset();
    this.requests.refresh();
    this.model.prepared = this.model.baseModel = undefined;
    this.model.preparedCache = undefined;
    this.model.spatialEffective = undefined;
    this.model.dirty = true;
  }

  adopted(): void {
    this.model.spatial?.authority.adopted();
    this.invalidateSpatialReveal();
    this.requests.adopted();
  }

  invalidateForDataChange(): void {
    this.model.preparedGeneration = {};
    this.invalidateSpatialReveal();
    this.model.spatial?.reset();
    this.model.dirty = true;
    this.requests.refresh();
  }

  announceTransitions(wasMounting: boolean, unavailableText: () => string): void {
    if (!wasMounting && this.preparedInvalid && !this.announcedPreparedInvalid) {
      this.announcements.announceAssertive(unavailableText());
    }
    this.announcedPreparedInvalid = this.preparedInvalid;
    if (!wasMounting && this.model.failed && !this.announcedPreparedRequestFailed) {
      this.announcements.announceAssertive(unavailableText());
    }
    this.announcedPreparedRequestFailed = this.model.failed;
  }

  refreshPreparedModel(): void {
    const { host, model } = this;
    if (!model.dirty) return;
    model.dirty = false;
    this.preparedInvalid = false;
    model.failed = false;
    model.baseModel = model.prepared = undefined;
    model.preparedCache = undefined;
    model.spatialEffective = undefined;
    const generation = model.preparedGeneration;
    const input = host.preparedDataInput();
    // A keyless update rechecks mutable prepared data. Leaving prepared mode also needs a redraw.
    model.changed ||= model.preparedActive || input !== null;
    this.spatialImport = undefined;
    model.pending = false;
    model.spatialActive = false;
    const activeSpatialPlot = this.spatialPlot();
    if (activeSpatialPlot) activeSpatialPlot.spatialKeyboardFocused = false;
    model.preparedActive = input !== null;
    try {
      if (input !== null) {
        const kind = Object.getOwnPropertyDescriptor(input, 'kind');
        if (generation !== model.preparedGeneration) return;
        if (kind && 'value' in kind && kind.value === 'spatial') {
          const type = model.type();
          if ((type !== 'scatter' && type !== 'bubble') || host.scaleType !== 'linear') {
            throw new TypeError('Incompatible spatial chart');
          }
          if (!spatialTools || !host.syncSpatialPlot()) {
            if (host.isConnected) this.#loadSpatialTools(generation);
            return;
          }
          model.spatial ??= new spatialTools.SpatialSourceController(
            this.element,
            () => this.#spatialChanged(),
            () => host.effectiveLocale,
            { deferDisconnect: true },
          );
          model.spatialActive = true;
          this.requests.setSource(undefined, undefined);
          model.spatial.bind(
            input as LyraSpatialChartSource,
            host.viewport,
            normalizeChartRecordLimit(host.maxRecords),
            host.selectedPointId,
            { type: type as 'scatter' | 'bubble' },
          );
          if (generation !== model.preparedGeneration) return;
          this.preparedInvalid = model.spatial.error;
          return;
        }
        const prepared = prepareChartModel(input, model.type(), normalizeChartRecordLimit(host.maxRecords));
        model.baseModel = model.prepared = prepared;
        this.requests.setSource(input, prepared.revision);
      } else {
        this.requests.setSource(undefined, undefined);
      }
    } catch {
      this.preparedInvalid = true;
      this.requests.setSource(undefined, undefined);
    }
  }

  revealSourcePoint(ref: LyraSeriesPointRef | string): Promise<boolean> {
    if (typeof ref === 'string') return this.#revealSpatialPoint(ref);
    return revealSeriesPoint(this.host, this.model, this.requests, ref, () => {
      this.model.preparedCache = undefined;
      const surface = this.surface();
      if (surface) {
        surface.descriptionMemo = surface.legendMemo = undefined;
        surface.dataTableRows = undefined;
      }
    }, () => {
      this.announcedPreparedRequestFailed = true;
      this.host.announcePreparedUnavailable();
    });
  }

  #loadSpatialTools(generation: object): void {
    this.model.pending = true;
    this.spatialImport = Promise.all([
      this.host.importSpatialTools(),
      this.host.ensureSpatialPlot(),
    ]).then(([module]) => {
      spatialTools = module;
      if (generation !== this.model.preparedGeneration) return;
      this.model.dirty = true;
      this.host.requestBaseUpdate();
    }, () => {
      if (generation !== this.model.preparedGeneration) return;
      this.preparedInvalid = true;
      this.model.pending = false;
      this.host.requestBaseUpdate();
    });
  }

  #spatialChanged(): void {
    const { model } = this;
    model.changed = true;
    model.pending = model.spatial.loading;
    model.failed = model.spatial.error;
    model.spatialEffective = undefined;
    const surface = this.surface();
    if (surface) {
      surface.descriptionMemo = surface.legendMemo = undefined;
      surface.dataTableRows = undefined;
    }
    this.host.requestBaseUpdate('spatialView', null);
    if (!model.spatial.loading || model.spatial.error) this.wakeSpatialWaiters();
  }

  async #revealSpatialPoint(id: string): Promise<boolean> {
    this.invalidateSpatialReveal();
    const canceled = new Promise<false>(resolve => { this.#spatialRevealToken = resolve; });
    const token = this.#spatialRevealToken!;
    try { return await Promise.race([canceled, this.#focusSpatialPoint(id, token)]); }
    finally { if (this.#spatialRevealToken === token) this.#spatialRevealToken = undefined; }
  }

  async #focusSpatialPoint(id: string, token: (result: false) => void): Promise<boolean> {
    const { host, model } = this;
    if (model.dirty) await host.updateComplete;
    if (this.spatialImport && !model.spatialActive) {
      await this.spatialImport;
      await host.updateComplete;
    }
    if (!model.spatialActive) return false;
    const epoch = model.spatial.authority.epoch;
    const binding = model.spatial.binding;
    const owner = host.ownerDocument;
    const current = () => token === this.#spatialRevealToken && model.spatialActive && host.isConnected &&
      owner === host.ownerDocument && binding === model.spatial.binding && epoch === model.spatial.authority.epoch;
    const viewport = await spatialTools!.revealSpatialViewport(model.spatial, id, current, () => host.canonicalHiddenDatasets());
    if (viewport === undefined || !current()) return false;
    if (viewport !== host.viewport) host.viewport = viewport;
    await host.updateComplete;
    if (!current()) return false;
    if (model.spatial.loading) await new Promise<void>(resolve => this.#spatialWaiters.add(resolve));
    if (!current() || model.spatial.error) return false;
    await host.rendererReady;
    await host.updateComplete;
    if (!current()) return false;
    const spatialPlot = this.spatialPlot();
    if (!spatialPlot) return false;
    const index = spatialPlot.spatialKeyboardItems().findIndex(item => 'id' in item && item.id === id);
    const canvas = host.canvasElement();
    if (index < 0 || !canvas) return false;
    spatialPlot.spatialKeyboardIndex = index;
    canvas.focus();
    spatialPlot.showSpatialKeyboardCue();
    return current() && !model.spatial.error && !model.spatial.loading && host.canvasElement() === canvas &&
      spatialPlot.spatialKeyboardItems().some(item => 'id' in item && item.id === id) &&
      host.renderRoot.querySelector(':focus') === canvas;
  }
}
