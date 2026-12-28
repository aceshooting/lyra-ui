import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { MAX_CHART_INPUT_ENTRIES, MAX_CHART_CONFIGURATION_DEPTH, admitChartArray, canonicalChartDatasetValues, canonicalChartLabelSnapshots, canonicalSeriesData, canonicalSeriesLower, canonicalSeriesPoints, chartRecordValue, projectChartPoint, projectChartDatum, projectChartStrings, projectChartAnnotations, isSafeChartConfigurationRecord, projectChartDataConfiguration } from './chart-input-projection.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { SpatialSourceController } from '../../../internal/spatial-source-controller.js';
import type { LyraSpatialChartPoint } from '../../../utilities/data-spatial.js';
import type { PreparedChartModel } from './chart-prepared-data.js';
import type { ChartStreamBuffer } from './chart-stream-buffer.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { chartBandLowerValues } from './chart-band.js';
import { readOwnDataValue, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { normalizeSize, type LyraSize } from '../../../internal/variants.js';
import { normalizeHiddenDatasets } from './chart-legend-visibility.js';
import { KeyedLegendVisibility } from './chart-keyed-visibility.js';
import { sampleCategoryWindow, type LyraChartCategoryRange } from './chart-category-zoom.js';
import { sampleChartTableIndexes, normalizeChartRecordLimit } from './chart-table-sampling.js';
import type { ChartHit, LyraChartZoomAxis, LyraChartAnnotation, LyraChartConfiguration, LyraChartDatasetConfiguration, LyraChartIndexAxis, LyraChartPoint, LyraChartSeries, RuntimeChart } from './chart-types.js';
import { chartDatumNumericValue, chartDatasetValue, chartDatasetValues, chartDatasetStack } from './chart-dataset-values.js';
import {
  deepMerge,
} from './chart-config-merge.js';
import type { ChartHost, LyraChartType } from './chart-host.js';

/** Lazy loader for the Chart.js canvas runtime (never downloaded by `<lr-histogram renderer="builtin">`). */
export const loadChartCanvasRuntime = /* @__PURE__ */ mapFeatureLoader(() => import('./chart-canvas-runtime.js'));

/** Lazy loader for the prepared-data and spatial source controller (only loaded when `preparedData` is supplied). */
export const loadChartPreparedRuntime = /* @__PURE__ */ mapFeatureLoader(() => import('./chart-prepared-controller.js'));

export interface RuntimeChartConfiguration extends LyraChartConfiguration {
  type: string;
  data: {
    labels: unknown[];
    datasets: LyraChartDatasetConfiguration[];
  };
  options: Record<string, unknown>;
}

const CHART_TYPES = new Set<LyraChartType>([
  'line',
  'bar',
  'scatter',
  'pie',
  'doughnut',
  'radar',
  'polarArea',
  'bubble',
]);

export function normalizeChartType(value: unknown): LyraChartType {
  return typeof value === 'string' && CHART_TYPES.has(value as LyraChartType)
    ? (value as LyraChartType)
    : 'bar';
}

/** An absent type restores the chart's own default. A present, unknown name still means bar. */
export function chartTypeConverter(defaultType: LyraChartType): (value: string | null) => LyraChartType {
  return (value) => value === null ? defaultType : normalizeChartType(value);
}

/**
 * Raw config can name a registered controller outside LyraChartType. Keep editor completion for the
 * built-in names.
 */
export type EffectiveChartType = LyraChartType | (string & {});

export interface ChartDatum {
  datasetIndex: number;
  index: number;
  label: string | undefined;
  value: unknown;
}

export interface EffectiveChartData {
  labels: unknown[];
  datasets: LyraChartDatasetConfiguration[];
}

export function normalizedChartPoint(value: unknown): LyraChartPoint | null {
  return projectChartPoint(projectChartDatum(value));
}

export function labelText(value: unknown): string {
  return normalizeLabel(rawLabelText(value, 0)) ?? '';
}

function rawLabelText(value: unknown, depth: number): string {
  if (value == null) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return String(value);
  const admission = admitChartArray(value);
  if (depth < MAX_CHART_CONFIGURATION_DEPTH && admission) {
    const values: string[] = [];
    for (let index = 0; index < admission.length; index += 1) {
      values.push(rawLabelText(readOwnDataValue(admission.source, String(index)), depth + 1));
    }
    return values.join(' ');
  }
  return '';
}

/** Callback/runtime labels are untrusted too; turn them into display text through descriptors. */
export function chartDatasetLabel(dataset: unknown): string {
  return labelText(chartDatasetValue(dataset, 'label'));
}

export function chartIndex(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

function chartCallbackDatasetIndex(value: unknown): number | undefined {
  return chartIndex(chartDatasetValue(value, 'datasetIndex'));
}

export function chartCallbackIndexes(value: unknown): ChartHit | undefined {
  const datasetIndex = chartCallbackDatasetIndex(value);
  const index = chartIndex(chartDatasetValue(value, 'index')) ??
    chartIndex(chartDatasetValue(value, 'dataIndex'));
  return datasetIndex === undefined || index === undefined ? undefined : { datasetIndex, index };
}

export function chartDatasetBoolean(dataset: unknown, property: PropertyKey): boolean | undefined {
  const value = chartDatasetValue(dataset, property);
  return typeof value === 'boolean' ? value : undefined;
}

export function chartDatasetAxis(dataset: unknown): 'y' | 'y2' {
  return chartDatasetValue(dataset, 'yAxisID') === 'y2' ||
      chartDatasetValue(dataset, 'axis') === 'y2'
    ? 'y2'
    : 'y';
}
/** Whether a `size` selects the compact plot tier. */
function isDenseChartSize(size: LyraSize): boolean {
  const step = normalizeSize(size);
  return step === 's' || step === 'xs' || step === '2xs';
}

/** Keep canonical input, sampled row identities and peer index mappings together. */
export class ChartModel {
  constructor(
    private readonly host: ChartHost,
    readonly view: {
      locale(): string;
      direction(): 'ltr' | 'rtl';
      localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
      config(): LyraChartConfiguration | undefined;
      width(): number;
      streamBuffer(): ChartStreamBuffer | undefined;
      slotted(): LyraChartConfiguration | undefined;
      hidden(): readonly number[] | undefined;
      stacked(axis: 'x' | 'y' | 'y2'): boolean;
      spatialTools(): typeof import('./chart-spatial-data.js');
    },
  ) {}

  spatialActive = false;
  spatial!: SpatialSourceController;
  preparedGeneration: object = {};
  legendDataGeneration: object = {};
  spatialPoints(): readonly LyraSpatialChartPoint[] {
    return this.spatial.points() as readonly LyraSpatialChartPoint[];
  }
  spatialSeriesPoints(visible = false): readonly LyraSpatialChartPoint[][] {
    const points = this.spatialPoints(), view = this.spatial.view, series = this.spatial.binding?.chart?.series ?? [];
    const groups = series.map(() => [] as LyraSpatialChartPoint[]);
    const indices = new Map(series.map((entry, index) => [entry.id, index]));
    for (const point of points) {
      const index = indices.get(point.seriesId);
      if (index !== undefined && (!visible || !!view && this.view.spatialTools().spatialContains(view, point))) groups[index]!.push(point);
    }
    return groups;
  }
  dirty = true;
  changed = false;
  pending = false;
  failed = false;
  preparedActive = false;
  baseModel?: PreparedChartModel;
  prepared?: PreparedChartModel;
  builtPrepared?: PreparedChartModel;
  /** Keep the drawn ring generation without materializing a snapshot on every stream frame. */
  drawnData?: EffectiveChartData | { buffer: ChartStreamBuffer; generation: number };
  preparedCache?: { model: PreparedChartModel; data: EffectiveChartData };

  isDrawnDataCurrent(): boolean {
    if (this.spatialActive) return true;
    if (this.preparedActive) return this.builtPrepared === this.prepared;
    const drawn = this.drawnData;
    if (!drawn) return true;
    if ('buffer' in drawn) {
      return this.view.streamBuffer() === drawn.buffer && drawn.buffer.generation === drawn.generation &&
        !this.hasExplicitConfigData();
    }
    return drawn === this.effectiveData();
  }

  /** Returns a style/config fingerprint when a live Chart.js instance can update prepared series in place. */
  preparedFastStyleKey(themeGeneration: number, hasExplicitScaleBounds: boolean): string | undefined {
    if (
      this.prepared?.kind !== 'series' ||
      this.spatialActive ||
      this.type() !== 'line' ||
      this.view.config() !== undefined ||
      this.host.scaleType !== 'linear' ||
      this.host.dataLabels ||
      this.host.stackTotals ||
      this.host.annotations.length > 0 ||
      this.host.plugins.length > 0 ||
      this.host.zoomable ||
      this.view.hidden() !== undefined ||
      hasExplicitScaleBounds ||
      this.host.formatter !== undefined ||
      this.host.valueFormatter !== undefined ||
      this.host.y2ValueFormatter !== undefined ||
      this.host.tooltipTitleFormatter !== undefined ||
      this.host.tooltipFooterFormatter !== undefined
    ) {
      return undefined;
    }
    return `${themeGeneration}|${this.view.locale()}|${this.view.direction()}|${this.host.size}|${this.host.axes}|${this.host.grid}|${this.host.indexAxis}|${this.host.area ? 1 : 0}|${this.view.stacked('x') ? 1 : 0}${this.view.stacked('y') ? 1 : 0}${this.view.stacked('y2') ? 1 : 0}|${this.host.withoutZeroBaseline ? 1 : 0}|${this.host.withoutAnimation ? 1 : 0}|${this.host.withoutTooltip ? 1 : 0}|${this.host.xLabel ?? ''}|${this.host.yLabel ?? ''}|${this.host.y2Label ?? ''}|${this.host.syncGroup}`;
  }
  spatialEffective?: {
    binding: unknown;
    result: unknown;
    selected: unknown;
    revealed: unknown;
    data: EffectiveChartData;
  };
  #labelsSnapshot?: { source: unknown; value: readonly string[] };
  #annotationsSnapshot?: {
    source: unknown;
    value: readonly LyraChartAnnotation[];
  };
  appliedLegendVisibility?: { chart: RuntimeChart; hidden: readonly number[] | undefined };
  hiddenDatasetsSnapshot?: {
    source: unknown;
    value: readonly number[] | undefined;
  };

  /** Public collection identities remain observable; internal computation uses these one-read copies. */
  canonicalLabels(): readonly string[] {
    const source = this.host.labels;
    if (this.#labelsSnapshot && Object.is(this.#labelsSnapshot.source, source))
      return this.#labelsSnapshot.value;
    if (typeof source === 'object' && source !== null && canonicalChartLabelSnapshots.has(source)) {
      this.#labelsSnapshot = { source, value: source };
      return source;
    }
    const value = projectChartStrings(source) ?? Object.freeze([]);
    this.#labelsSnapshot = { source, value };
    return value;
  }

  canonicalAnnotations(): readonly LyraChartAnnotation[] {
    const source = this.host.annotations;
    if (this.#annotationsSnapshot && Object.is(this.#annotationsSnapshot.source, source))
      return this.#annotationsSnapshot.value;
    const value = projectChartAnnotations(source);
    this.#annotationsSnapshot = { source, value };
    return value;
  }

  readonly #datasetVisibilityByKey = new KeyedLegendVisibility();
  readonly datumVisibilityByKey = new KeyedLegendVisibility();

  keyedDatasets() {
    if (this.host.datasetKeys === undefined) return undefined;
    return this.#datasetVisibilityByKey.resolve(this.host.datasetKeys, this.host.hiddenDatasetKeys, this.effectiveData().datasets.length);
  }

  hiddenDatumIndexes(count: number): readonly number[] {
    // hiddenDatums normalizes missing input to an empty array.
    return this.datumVisibilityByKey.resolve(this.host.datumKeys, this.host.hiddenDatumKeys, count)?.indexes ??
      normalizeHiddenDatasets(this.host.hiddenDatums, count)!;
  }

  /** Whether `size` selects the compact plot tier. */
  get compactPlot(): boolean {
    return isDenseChartSize(this.host.size);
  }

  get zoomMode(): LyraChartZoomAxis {
    return this.host.zoomAxis === 'y' || this.host.zoomAxis === 'xy' ? this.host.zoomAxis : 'x';
  }

  zoomBounds(axis: 'x' | 'y', min: number, max: number): { min: number; max: number } {
    const input = chartDatasetValue(this.host.zoomLimits, axis);
    const floor = chartDatasetValue(input, 'min'), ceiling = chartDatasetValue(input, 'max');
    const lo = typeof floor === 'number' && Number.isFinite(floor) ? Math.max(min, floor) : min;
    const hi = typeof ceiling === 'number' && Number.isFinite(ceiling) ? Math.min(max, ceiling) : max;
    return lo < hi ? { min: lo, max: hi } : { min, max };
  }

  /**
   * The single data model used by every chart surface. `config.data` follows the same merge rule
   * as the Chart.js render config: an explicit labels/datasets array replaces the generated array,
   * while an omitted member falls back to the simplified property surface.
   */
  effectiveData(): EffectiveChartData {
    if (this.spatialActive) {
      const binding = this.spatial.binding;
      const result = this.spatial.result;
      const selected = this.spatial.selected;
      const revealed = this.spatial.revealed;
      const cached = this.spatialEffective;
      if (
        cached &&
        cached.binding === binding &&
        cached.result === result &&
        cached.selected === selected &&
        cached.revealed === revealed
      ) {
        return cached.data;
      }
      const groups = this.spatialSeriesPoints();
      const datasets = (binding?.chart?.series ?? []).map((series, index) => {
        const data = groups[index]!.map(point => Object.freeze({
          x: point.x,
          y: point.y,
          ...(point.radius === undefined ? {} : { r: point.radius }),
          ...(point.label === undefined ? {} : { label: point.label }),
        }));
        Object.freeze(data);
        const dataset = Object.freeze({ label: series.label, ...(series.color === undefined ? {} : { color: series.color }), data });
        canonicalChartDatasetValues.set(dataset, data);
        return dataset;
      });
      const labels: unknown[] = [];
      Object.freeze(labels);
      Object.freeze(datasets);
      const data: EffectiveChartData = { labels, datasets };
      Object.freeze(data);
      // Queued renders after teardown must leave the snapshot released.
      if (this.host.isConnected) this.spatialEffective = { binding, result, selected, revealed, data };
      return data;
    }
    if (this.preparedActive) {
      const model = this.prepared;
      if (!model) return { labels: [], datasets: [] };
      if (this.preparedCache?.model === model) return this.preparedCache.data;
      const datasets = model.series.map(series => {
        const data = model.kind === 'series'
          ? series.samples.map(point => point ? Object.freeze({ x: point.x, y: point.y, label: String(point.sourceIndex) }) : null)
          : [...series.values];
        Object.freeze(data);
        const dataset = Object.freeze({ label: series.label, data });
        canonicalChartDatasetValues.set(dataset, data);
        return dataset;
      });
      const data = { labels: [...model.labels], datasets };
      this.preparedCache = { model, data };
      return data;
    }
    // Immutable input identities let hover, keyboard and render share a projection.
    const labels = this.canonicalLabels();
    const datasets = this.host.datasets;
    const config = this.host.config ?? this.view.slotted();
    const memo = this.#effectiveDataMemo;
    if (memo?.labels === labels && memo.datasets === datasets && memo.config === config)
      return memo.value;
    const generated: EffectiveChartData = {
      labels: [...labels],
      datasets: datasets.map((series) => {
        const { points: _points, bandPoints: _bandPoints, ...safeSeries } = series;
        const values = canonicalSeriesPoints(series) ?? canonicalSeriesData(series);
        const data = [...values];
        Object.freeze(data);
        const dataset = {
          ...safeSeries,
          data,
          yAxisID: series.axis === 'y2' ? 'y2' : 'y',
        };
        canonicalChartDatasetValues.set(dataset, values);
        const lower = canonicalSeriesLower(series);
        if (lower) chartBandLowerValues.set(dataset, lower);
        return Object.freeze(dataset);
      }),
    };
    Object.freeze(generated.labels);
    Object.freeze(generated.datasets);
    const override = projectChartDataConfiguration(this.view.config()?.data);
    // Only raw datasets need merging. Simplified series already crossed the descriptor boundary.
    let value = generated;
    if (override && override.datasets === undefined) {
      value = { labels: (override.labels ?? generated.labels) as unknown[], datasets: generated.datasets };
    } else if (override) {
      const projected = projectChartDataConfiguration(deepMerge(generated, override));
      value = {
        labels: (projected?.labels ?? []) as unknown[],
        datasets: (projected?.datasets ?? []) as LyraChartDatasetConfiguration[],
      };
    }
    this.#effectiveDataMemo = { labels, datasets, config, value };
    return value;
  }

  #effectiveDataMemo?: {
    labels: readonly string[];
    datasets: readonly LyraChartSeries[];
    config: unknown;
    value: EffectiveChartData;
  };

  /** Validates peer callback indexes against the visual data sent to Chart.js. */
  callbackDatasetIndex(
    value: unknown,
    effective = this.effectiveData(),
  ): number | undefined {
    const datasetIndex = chartCallbackDatasetIndex(value);
    if (datasetIndex === undefined) return undefined;
    const visualDatasetCount = this.visualSeries?.length ?? effective.datasets.length;
    if (datasetIndex >= visualDatasetCount) return undefined;
    const sourceDatasetIndex = this.visualSeries?.[datasetIndex] ?? datasetIndex;
    return effective.datasets[sourceDatasetIndex] ? datasetIndex : undefined;
  }

  /** Validates a peer callback's visual row as well as its visual dataset. */
  callbackIndexes(
    value: unknown,
    effective = this.effectiveData(),
  ): ChartHit | undefined {
    const hit = chartCallbackIndexes(value);
    if (!hit) return undefined;
    const visualDatasetCount = this.visualSeries?.length ?? effective.datasets.length;
    if (hit.datasetIndex >= visualDatasetCount) return undefined;
    const sourceDatasetIndex = this.visualSeries?.[hit.datasetIndex] ?? hit.datasetIndex;
    const dataset = effective.datasets[sourceDatasetIndex];
    if (!dataset) return undefined;
    const visualRowCount = this.visualRows?.length ?? chartDatasetValues(dataset).length;
    return hit.index < visualRowCount ? hit : undefined;
  }

  /** The public controlled snapshot when supplied, otherwise the effective configuration default. */
  effectiveHiddenDatasetIndexes(): number[] {
    const effective = this.effectiveData();
    const controlled = normalizeHiddenDatasets(
      this.view.hidden(),
      effective.datasets.length,
    );
    if (controlled !== undefined) return controlled;
    return effective.datasets.flatMap((dataset, index) =>
      chartDatasetBoolean(dataset, 'hidden') === true ? [index] : []
    );
  }

  /** Applies the public controlled state to the live Chart.js metadata after any data replacement. */
  applyDatasetVisibility(chart = this.host.chart): boolean {
    if (!chart) return false;
    const sourceDatasetCount = this.effectiveData().datasets.length;
    const datasetCount = this.visualSeries?.length ?? sourceDatasetCount;
    const controlled = normalizeHiddenDatasets(
      this.view.hidden(),
      sourceDatasetCount,
    );
    if (controlled === undefined) {
      for (let index = 0; index < datasetCount; index++) {
        // Clear peer metadata so resetting hiddenDatasets restores the configured hidden flag.
        try {
          const metadata = chart.getDatasetMeta?.(index);
          if (metadata) metadata.hidden = null;
        } catch {
          // A plugin-owned metadata accessor can throw on read or write.
        }
      }
      return datasetCount > 0;
    }
    const hidden = new Set(controlled);
    for (let index = 0; index < datasetCount; index++) {
      const sourceIndex = this.visualSeries?.[index] ?? index;
      try {
        chart.setDatasetVisibility(index, !hidden.has(sourceIndex));
      } catch {
      }
    }
    return datasetCount > 0;
  }

  isSliceChart(): boolean {
    return ['pie', 'doughnut', 'polarArea'].includes(this.type());
  }

  /** Reconcile through Chart.js's public category visibility API after data/index remapping. */
  applyDatumVisibility(chart = this.host.chart): boolean {
    if (!chart || !this.isSliceChart()) return false;
    const sample = this.dataTableSample();
    const rows = this.visualRows;
    const hidden = new Set(this.hiddenDatumIndexes(sample.rowCount));
    let changed = false;
    for (let index = 0; index < (rows?.length ?? sample.rowCount); index++) {
      const visible = !hidden.has(rows?.[index] ?? index);
      try {
        if (chart.getDataVisibility?.(index) === !visible) {
          chart.toggleDataVisibility?.(index);
          changed = true;
        }
      } catch {
        // Continue reconciling other datasets if one peer fails.
      }
    }
    return changed;
  }

  hasExplicitConfigData(): boolean {
    const config = this.view.config();
    if (!isSafeChartConfigurationRecord(config)) return false;
    const data = chartRecordValue(config, 'data');
    return data !== MISSING_OWN_DATA_DESCRIPTOR && data !== UNSAFE_OWN_DATA_DESCRIPTOR;
  }

  /** `config.data` may replace only the labels; the simplified series are then still in use. */
  hasExplicitConfigDatasets(): boolean {
    return projectChartDataConfiguration(this.view.config()?.data)?.datasets !== undefined;
  }

  datasetLabel(dataset: LyraChartDatasetConfiguration, index: number): string {
    return chartDatasetLabel(dataset) || this.view.localize('chartPointLabel', undefined, {
      n: getNumberFormat(this.view.locale()).format(index + 1),
    });
  }

  isPointDataset(dataset: LyraChartDatasetConfiguration): boolean {
    const values = chartDatasetValues(dataset);
    return (
      this.type() === 'scatter' ||
      this.type() === 'bubble' ||
      values.some((value) => normalizedChartPoint(value) !== null)
    );
  }
  scaledSliceDatasets = new Set<number>();
  visualSeries?: readonly number[];
  visualRows?: readonly number[];
  categoryWindow?: LyraChartCategoryRange;
  /** The axis that a completed zoom reports, and the only one that can hold a category window. */
  get zoomRangeAxis(): 'x' | 'y' { return this.zoomMode === 'y' ? 'y' : 'x'; }

  /**
   * Sum one axis and stack group using the table's source values. Unnamed series share the implicit
   * group and bands belong to none. A category with no values has a null total.
   */
  computeStackTotals(
    axisId: 'y' | 'y2' = 'y',
    stackGroup?: string,
  ): (number | null)[] {
    const effective = this.effectiveData();
    const members = effective.datasets.filter(
      (dataset) => chartDatasetAxis(dataset) === axisId && chartDatasetStack(dataset) === stackGroup && !chartBandLowerValues.has(dataset),
    );
    const categoryCount = members.reduce(
      (max, dataset) => Math.max(max, chartDatasetValues(dataset).length),
      effective.labels.length
    );
    const totals: (number | null)[] = [];
    for (let i = 0; i < categoryCount; i++) {
      let sum = 0;
      let any = false;
      for (const dataset of members) {
        const value = chartDatasetValues(dataset)[i];
        const numeric = chartDatumNumericValue(value);
        if (numeric === undefined) continue;
        sum = finiteAdd(sum, numeric);
        any = true;
      }
      totals.push(any ? sum : null);
    }
    return totals;
  }

  effectiveIndexAxis(): LyraChartIndexAxis {
    return this.host.indexAxis === 'y' ? 'y' : 'x';
  }

  /**
   * Use the merged controller type before drawing so updates can detect when they must replace the
   * Chart.js instance.
   */
  type(): EffectiveChartType {
    const config = this.view.config();
    return (
      (config?.type as EffectiveChartType | undefined) ?? normalizeChartType(this.host.type)
    );
  }

  /** Keep proportional slice geometry finite while every Lyra readout retains source values. */
  scaleExtremeSlices(config: RuntimeChartConfiguration): void {
    this.scaledSliceDatasets.clear();
    if ((config.type !== 'pie' && config.type !== 'doughnut') || this.hasExplicitConfigDatasets()) return;
    for (const [index, dataset] of config.data.datasets.entries()) {
      const source = chartDatasetValues(dataset);
      const maximum = source.reduce<number>((largest, value) => {
        const number = chartDatumNumericValue(value);
        return number === undefined ? largest : Math.max(largest, Math.abs(number));
      }, 0);
      // Chart.js multiplies before dividing. Scale first to avoid overflow and unbounded arc loops.
      if (maximum <= Number.MAX_SAFE_INTEGER) continue;
      dataset.data = source.map((value) => {
        const number = chartDatumNumericValue(value);
        return number === undefined ? value : number / maximum;
      });
      this.scaledSliceDatasets.add(index);
    }
  }

  dataTableSample(effective = this.effectiveData()) {
    const maxRecords = normalizeChartRecordLimit(this.host.maxRecords);
    const width = this.view.width();
    if (this.#dataTableSampleMemo?.effective === effective && this.#dataTableSampleMemo.maxRecords === maxRecords &&
      this.#dataTableSampleMemo.width === width && this.#dataTableSampleMemo.range === this.categoryWindow) return this.#dataTableSampleMemo.value;
    // Spreading a wide dataset list into Math.max can exceed the argument limit.
    let rowCount = effective.labels.length;
    for (const dataset of effective.datasets) {
      rowCount = Math.max(rowCount, chartDatasetValues(dataset).length);
    }
    const values = effective.datasets.map(dataset => chartDatasetValues(dataset));
    const indexes = this.prepared || this.spatialActive ? { rowIndexes: Array.from({ length: rowCount }, (_, index) => index).filter(index => values.some(series => series[index] != null)), seriesIndexes: Array.from({ length: effective.datasets.length }, (_, index) => index) } : sampleChartTableIndexes(rowCount, effective.datasets.length, {
      maxRecords, width,
      ...(this.categoryWindow ? {} : { valueAt: (row: number, series: number) => chartDatumNumericValue(values[series]?.[row]) }),
    });
    const window = this.categoryWindow && !this.prepared && !this.spatialActive && indexes.rowIndexes.length && indexes.seriesIndexes.length
      ? sampleCategoryWindow(this.categoryWindow, rowCount, indexes.rowIndexes.length, indexes.seriesIndexes,
        (row, series) => chartDatumNumericValue(values[series]?.[row]))
      : undefined;
    const helpers = effective.datasets.some(dataset => chartDatasetValue(dataset, 'legend') === false);
    let semanticSeries = indexes.seriesIndexes, semanticRows = window?.sample ?? indexes.rowIndexes;
    if (helpers) {
      const visibleIndexes = effective.datasets.flatMap((dataset, index) => chartDatasetValue(dataset, 'legend') === false ? [] : [index]);
      const visibleCount = visibleIndexes.length ? visibleIndexes.reduce((count, index) => Math.max(count, values[index]!.length), effective.labels.length) : 0;
      const semantic = sampleChartTableIndexes(visibleCount, visibleIndexes.length, { maxRecords, width,
        valueAt: (row, index) => chartDatumNumericValue(values[visibleIndexes[index]!]![row]) });
      semanticSeries = semantic.seriesIndexes.map(index => visibleIndexes[index]!);
      semanticRows = window ? window.sample.filter(row => row < visibleCount) : semantic.rowIndexes;
    }
    const value = {
      rowCount,
      seriesCount: effective.datasets.length,
      ...indexes, semanticSeries, semanticRows, window, rowIndexes: window?.sample ?? indexes.rowIndexes,
    };
    this.#dataTableSampleMemo = { effective, maxRecords, width, range: this.categoryWindow, value };
    return value;
  }

  #dataTableSampleMemo?: {
    maxRecords: number;
    width: number;
    effective: EffectiveChartData;
    range: LyraChartCategoryRange | undefined;
    value: { semanticSeries: readonly number[]; semanticRows: readonly number[]; window: ReturnType<typeof sampleCategoryWindow> | undefined; rowCount: number; seriesCount: number } & ReturnType<typeof sampleChartTableIndexes>;
  };

  drawsAllCategoryMarks(sample: { rowCount: number; seriesCount: number }): boolean {
    if (this.host.sampling !== 'none' || this.preparedActive || this.spatialActive ||
        sample.rowCount > Math.floor(MAX_CHART_INPUT_ENTRIES / Math.max(1, sample.seriesCount))) return false;
    return this.categoryAxis() !== undefined;
  }

  categoryAxis(): 'x' | 'y' | undefined {
    const type = this.type();
    if (type !== 'line' && type !== 'bar') return undefined;
    const config = this.view.config();
    const axis = (chartDatasetValue(config?.options, 'indexAxis') ?? this.effectiveIndexAxis()) === 'y' ? 'y' : 'x';
    const scales = chartDatasetValue(config?.options, 'scales');
    const scaleType = chartDatasetValue(chartDatasetValue(scales, axis), 'type');
    const compatible = (scaleType === undefined || scaleType === 'category') && this.effectiveData().datasets.every(dataset => {
      const controller = chartDatasetValue(dataset, 'type');
      return controller === undefined || controller === 'line' || controller === 'bar' || controller === 'band';
    });
    return compatible && (this.preparedActive || this.hasExplicitConfigDatasets() || !this.host.datasets.some(series => series.bandPoints !== undefined)) ? axis : undefined;
  }

  generatedDataIsSampled(): boolean {
    if (this.spatialActive) return false;
    const sample = this.dataTableSample();
    if (sample.rowCount === 0 || sample.seriesCount === 0) return false;
    return ( sample.rowIndexes.length < sample.rowCount || sample.seriesIndexes.length < sample.seriesCount
    );
  }
}
