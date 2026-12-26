import { callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import type { SourceRequestController } from '../../../internal/source-request-controller.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { prepareChartModel } from '../../../internal/chart-prepared-data.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import { MAX_LITE_CHART_RECORDS, normalizeChartRecordLimit } from './chart-table-sampling.js';
import type { LiteChartHost } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';
import { pointerSvgPosition, type LiteChartPlot, type LiteChartPreparedModule } from './lite-chart-plot.js';
import type { LiteChartTable } from './lite-chart-table.js';

const loadPreparedModule = /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-prepared.js'));

export interface LiteChartPreparedControllerHooks {
  readonly svgEl: () => SVGSVGElement | undefined;
  readonly updateComplete: () => Promise<boolean>;
  readonly requestUpdate: () => void;
  readonly effectiveLocale: () => string;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly announceAssertive: (text: string) => void;
}

/**
 * Coordinates lazy prepared-series module loading, prepared-data model admission, source point
 * reveal overlays, time-comparison hover/focus readouts, and prepared accessible summaries.
 */
export type LiteChartPreparedHost = LiteChartHost & {
  readonly preparedData: LyraChartPreparedData | null;
  readonly description: string | null;
};

export class LiteChartPreparedController {
  invalid = false;
  announcedInvalid = false;
  #requests?: SourceRequestController<'point'>;
  #pendingLoad?: Promise<void>;

  constructor(
    private readonly host: LiteChartPreparedHost,
    private readonly model: LiteChartModel,
    private readonly plot: LiteChartPlot,
    private readonly table: LiteChartTable,
    private readonly hooks: LiteChartPreparedControllerHooks,
  ) {}

  get loadedModule(): LiteChartPreparedModule | undefined {
    return loadPreparedModule.loaded;
  }

  get pendingLoad(): Promise<void> | undefined {
    return this.#pendingLoad;
  }

  ensureModule(rerender: boolean): Promise<LiteChartPreparedModule | undefined> {
    if (loadPreparedModule.loaded) return Promise.resolve(loadPreparedModule.loaded);
    const load = loadPreparedModule().then((mod) => {
      if (rerender && this.host.isConnected) this.hooks.requestUpdate();
      return mod;
    }, () => undefined);
    if (rerender && !this.#pendingLoad) {
      const pending = load.then(() => undefined).finally(() => {
        if (this.#pendingLoad === pending) this.#pendingLoad = undefined;
      });
      this.#pendingLoad = pending;
    }
    return load;
  }

  refreshModel(): void {
    if (!this.model.dirty) return;
    this.model.dirty = false;
    this.model.changed = true;
    this.invalid = false;
    this.model.failed = false;
    this.model.baseModel = this.model.prepared = undefined;
    this.model.preparedCache = undefined;
    this.model.polarScale = undefined;
    const input = this.host.preparedData;
    this.model.preparedActive = input !== null;
    try {
      if (input !== null) {
        const model = prepareChartModel(
          input,
          this.model.type,
          normalizeChartRecordLimit(this.host.maxRecords, MAX_LITE_CHART_RECORDS),
          { tableCells: Number.POSITIVE_INFINITY },
        );
        if (model.kind === 'series' && this.host.stacked) {
          throw new TypeError('Ordered series cannot be stacked');
        }
        this.model.baseModel = this.model.prepared = model;
        this.#requests?.setSource(input, model.revision);
      } else {
        this.#requests?.setSource(undefined, undefined);
      }
    } catch {
      this.invalid = true;
      this.#requests?.setSource(undefined, undefined);
    }
  }

  async revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean> {
    if (!this.host.isConnected || !ref || typeof ref.seriesId !== 'string') return false;
    const mod = loadPreparedModule.loaded ?? await this.ensureModule(false);
    if (!mod || !this.host.isConnected) return false;
    if (this.model.dirty) await this.hooks.updateComplete();
    if (!this.host.isConnected) return false;
    if (!this.#requests) {
      this.#requests = new mod.SourceRequestController(this.host as never, {
        channels: ['point'] as const,
        onReset: () => { this.model.pending = false; },
        deferDisconnect: true,
      });
      if (this.model.baseModel && this.host.preparedData !== null) {
        this.#requests.setSource(this.host.preparedData, this.model.baseModel.revision);
      }
    }
    return mod.revealSeriesPoint(
      this.host,
      this.model,
      this.#requests,
      ref,
      () => {
        this.model.preparedCache = undefined;
        this.model.recordSampleMemo = undefined;
        this.model.tableSampleMemo = undefined;
        this.model.marksMemo = undefined;
        this.model.listedMarksMemo = undefined;
        this.table.rows = undefined;
      },
      () => {
        this.hooks.announceAssertive(this.hooks.localize('chartPreparedUnavailable'));
      },
    );
  }

  showTimeReading(time?: number): void {
    const output = this.host.renderRoot.querySelector<HTMLElement>('[part="time-readout"]');
    if (!output) return;
    if (
      time === undefined ||
      !this.model.prepared?.series ||
      !this.host.timeComparison ||
      this.host.withoutTooltip ||
      !loadPreparedModule.loaded
    ) {
      output.textContent = '';
      return;
    }
    const text = loadPreparedModule.loaded.formatTimeComparisonReading(
      this.model,
      this.host.timeComparison,
      this.host.timeZone,
      time,
      this.hooks.effectiveLocale(),
    );
    if (output.textContent !== text) output.textContent = text;
  }

  comparisonPointer(event: PointerEvent): void {
    const bounds = this.plot.comparisonBounds;
    if (!bounds?.width) return;
    const position = pointerSvgPosition(this.hooks.svgEl(), event);
    if (!position) return;
    const fraction = (position.x - bounds.left) / bounds.width;
    if (
      fraction < 0 ||
      fraction > 1 ||
      position.y < this.plot.syncPlot.y ||
      position.y > this.plot.syncPlot.y + this.plot.syncPlot.height
    ) {
      this.showTimeReading();
      return;
    }
    const t = this.hooks.effectiveDirection() === 'rtl' ? 1 - fraction : fraction;
    this.showTimeReading((1 - t) * bounds.min + t * bounds.max);
  }

  description(): string {
    const model = this.model.prepared;
    if (!model) return this.host.description ?? '';
    const mod = loadPreparedModule.loaded;
    if (!mod) return this.host.description ?? '';
    const locale = this.hooks.effectiveLocale();
    return mod.formatPreparedSeriesSummary({
      model,
      baseModel: this.model.baseModel,
      description: this.host.description,
      localize: this.hooks.localize,
      formatCount: (value) => formatChartValue(value, locale),
      formatExtreme: (value, { datasetIndex, seriesLabel, statistic }) =>
        callerFormatterText(this.host.formatter, {
          value,
          surface: 'spoken',
          statistic,
          axis: 'y',
          datasetIndex,
          seriesLabel,
        }) ?? formatChartValue(value, locale),
    });
  }

  refreshRequests(): void {
    this.#requests?.refresh();
  }

  adopted(): void {
    this.#requests?.adopted();
  }
}
