import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import {
  MAX_CHART_INPUT_ENTRIES,
  canonicalChartLabelSnapshots,
  canonicalSeriesData,
  canonicalSeriesLower,
  canonicalSeriesPoints,
  createStreamedChartSeries,
} from './chart-input-projection.js';
import type { ChartHost } from './chart-host.js';
import type { ChartModel } from './chart-model.js';
import { sampleChartTableIndexes } from './chart-table-sampling.js';
import type { LyraChartSeries, RuntimeChart } from './chart-types.js';

export interface ChartStreamSyncOptions {
  readonly maxRecords: number;
  readonly width: number;
  readonly allowAllMarks: boolean;
  readonly model: ChartModel;
}

/**
 * Returns the bounded ring-buffer capacity when `appendData()` can stream through a zero-copy
 * columnar ring buffer, or `0` when the chart must use the full category-append path.
 */
export function canUseChartStreamBuffer(
  host: Pick<ChartHost, 'datasets'>,
  model: ChartModel,
  maxPoints: number,
): number {
  const requested = Number.isFinite(maxPoints) ? Math.floor(maxPoints) : 0;
  if (requested <= 0) return 0;
  if (model.preparedActive || model.spatialActive || model.hasExplicitConfigData()) return 0;
  const datasets = host.datasets;
  if (datasets.length === 0) return 0;
  for (let i = 0; i < datasets.length; i += 1) {
    const series = datasets[i]!;
    if (series.type === 'band') return 0;
    if (canonicalSeriesPoints(series) !== undefined || canonicalSeriesLower(series) !== undefined) return 0;
    if (
      Array.isArray(series.color) ||
      Array.isArray(series.pointRadius) ||
      (series.pointColors !== undefined && series.pointColors.length > 0) ||
      (series.segmentColors !== undefined && series.segmentColors.length > 0)
    ) {
      return 0;
    }
  }
  return Math.min(requested, MAX_CHART_INPUT_ENTRIES);
}

/**
 * Pre-allocated columnar ring buffer for bounded streaming updates on `<lr-chart>`.
 *
 * Stores numeric series values in fixed `Float64Array` rings (`NaN` represents `null`) and
 * category labels in a matching string ring so high-frequency `appendData()` calls overwrite in
 * place with zero per-append array copies, while materializing frozen snapshots lazily on demand.
 */
export class ChartStreamBuffer {
  readonly capacity: number;
  readonly seriesCount: number;
  readonly #baseSeries: readonly LyraChartSeries[];
  readonly #labels: string[];
  readonly #columns: Float64Array[];
  #head = 0;
  #count = 0;
  #generation = 1;
  #labelsCache?: { generation: number; value: readonly string[] };
  #seriesCache?: { generation: number; value: readonly LyraChartSeries[] };

  constructor(
    capacity: number,
    initialLabels: readonly string[],
    baseSeries: readonly LyraChartSeries[],
  ) {
    this.capacity = Math.max(1, Math.min(Math.floor(capacity), MAX_CHART_INPUT_ENTRIES));
    this.seriesCount = baseSeries.length;
    this.#baseSeries = baseSeries;
    this.#labels = new Array<string>(this.capacity);
    this.#columns = Array.from({ length: this.seriesCount }, () => new Float64Array(this.capacity));

    let domainLength = initialLabels.length;
    for (let s = 0; s < this.seriesCount; s += 1) {
      const length = canonicalSeriesData(baseSeries[s]!).length;
      if (length > domainLength) domainLength = length;
    }
    const keep = Math.min(domainLength, this.capacity);
    const start = domainLength - keep;
    for (let i = 0; i < keep; i += 1) {
      this.#labels[i] = initialLabels[start + i] ?? '';
    }
    for (let s = 0; s < this.seriesCount; s += 1) {
      const source = canonicalSeriesData(baseSeries[s]!);
      const column = this.#columns[s]!;
      for (let i = 0; i < keep; i += 1) {
        const raw = source[start + i];
        column[i] = typeof raw === 'number' && Number.isFinite(raw) ? raw : Number.NaN;
      }
    }
    this.#head = 0;
    this.#count = keep;
  }

  get count(): number {
    return this.#count;
  }

  get generation(): number {
    return this.#generation;
  }

  labelAt(logicalIndex: number): string {
    return this.#labels[(this.#head + logicalIndex) % this.capacity]!;
  }

  valueAt(seriesIndex: number, logicalIndex: number): number | null {
    const raw = this.#columns[seriesIndex]![(this.#head + logicalIndex) % this.capacity]!;
    return Number.isNaN(raw) ? null : raw;
  }

  /** Appends one category in O(seriesCount) with zero heap allocations. */
  push(label: string, values: unknown): void {
    const safeLabel = typeof label === 'string' ? label : '';
    let writeIndex: number;
    if (this.#count < this.capacity) {
      writeIndex = (this.#head + this.#count) % this.capacity;
      this.#count += 1;
    } else {
      writeIndex = this.#head;
      this.#head = (this.#head + 1) % this.capacity;
    }
    this.#labels[writeIndex] = safeLabel;
    const isArray = Array.isArray(values);
    const valuesLength = isArray ? values.length : 0;
    for (let s = 0; s < this.seriesCount; s += 1) {
      let numeric = Number.NaN;
      if (isArray && s < valuesLength) {
        const descriptor = getOwnDataDescriptor(values, String(s));
        if (
          descriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
          descriptor !== UNSAFE_OWN_DATA_DESCRIPTOR &&
          typeof descriptor.value === 'number' &&
          Number.isFinite(descriptor.value)
        ) {
          numeric = descriptor.value;
        }
      }
      this.#columns[s]![writeIndex] = numeric;
    }
    this.#generation += 1;
  }

  /** Creates a resized ring buffer retaining the newest entries up to `nextCapacity`. */
  resize(nextCapacity: number): ChartStreamBuffer {
    return new ChartStreamBuffer(nextCapacity, this.materializeLabels(), this.materializeDatasets());
  }

  /** Materializes an immutable label snapshot cached for the current ring generation. */
  materializeLabels(): readonly string[] {
    if (this.#labelsCache?.generation === this.#generation) return this.#labelsCache.value;
    const count = this.#count;
    const capacity = this.capacity;
    const head = this.#head;
    const out = new Array<string>(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = this.#labels[(head + i) % capacity]!;
    }
    Object.freeze(out);
    canonicalChartLabelSnapshots.add(out);
    this.#labelsCache = { generation: this.#generation, value: out };
    return out;
  }

  /** Materializes immutable series snapshots cached for the current ring generation. */
  materializeDatasets(): readonly LyraChartSeries[] {
    if (this.#seriesCache?.generation === this.#generation) return this.#seriesCache.value;
    const count = this.#count;
    const capacity = this.capacity;
    const head = this.#head;
    const out = new Array<LyraChartSeries>(this.seriesCount);
    for (let s = 0; s < this.seriesCount; s += 1) {
      const column = this.#columns[s]!;
      const data = new Array<number | null>(count);
      for (let i = 0; i < count; i += 1) {
        const raw = column[(head + i) % capacity]!;
        data[i] = Number.isNaN(raw) ? null : raw;
      }
      Object.freeze(data);
      out[s] = createStreamedChartSeries(this.#baseSeries[s]!, data);
    }
    Object.freeze(out);
    this.#seriesCache = { generation: this.#generation, value: out };
    return out;
  }

  /**
   * Synchronizes the ring buffer into Chart.js's live `data.labels` and `data.datasets[s].data`
   * arrays in place without rebuilding `chart.data` or `chart.options`. Returns `false` if the
   * live chart arrays cannot be safely updated in place.
   */
  syncToChart(chart: RuntimeChart, options: ChartStreamSyncOptions): boolean {
    const data = chart.data;
    if (
      !data ||
      !Array.isArray(data.labels) ||
      !Array.isArray(data.datasets) ||
      data.datasets.length !== this.seriesCount ||
      Object.isFrozen(data.labels)
    ) {
      return false;
    }
    for (let s = 0; s < this.seriesCount; s += 1) {
      const target = data.datasets[s]?.data;
      if (!Array.isArray(target) || Object.isFrozen(target)) return false;
    }

    const count = this.#count;
    const capacity = this.capacity;
    const head = this.#head;
    const seriesCount = this.seriesCount;
    const allMarks = options.allowAllMarks && count <= Math.floor(MAX_CHART_INPUT_ENTRIES / Math.max(1, seriesCount));
    const maxBudgetRows = Math.floor(options.maxRecords / Math.max(1, seriesCount));
    const effectiveWidth = options.width > 0 ? options.width : Number.POSITIVE_INFINITY;
    const needsSampling = !allMarks && (count > maxBudgetRows || count > effectiveWidth);

    const targetLabels = data.labels as string[];
    if (!needsSampling) {
      targetLabels.length = count;
      for (let i = 0; i < count; i += 1) {
        targetLabels[i] = this.#labels[(head + i) % capacity]!;
      }
      for (let s = 0; s < seriesCount; s += 1) {
        const column = this.#columns[s]!;
        const target = data.datasets[s]!.data as (number | null)[];
        target.length = count;
        for (let i = 0; i < count; i += 1) {
          const raw = column[(head + i) % capacity]!;
          target[i] = Number.isNaN(raw) ? null : raw;
        }
      }
      options.model.visualRows = undefined;
      options.model.visualSeries = undefined;
      return true;
    }

    const sample = sampleChartTableIndexes(count, seriesCount, {
      maxRecords: options.maxRecords,
      width: options.width,
      valueAt: (row, s) => {
        const raw = this.#columns[s]![(head + row) % capacity]!;
        return Number.isNaN(raw) ? undefined : raw;
      },
    });
    if (sample.seriesIndexes.length < seriesCount) return false;
    const rowIndexes = sample.rowIndexes;
    const length = rowIndexes.length;
    targetLabels.length = length;
    for (let i = 0; i < length; i += 1) {
      targetLabels[i] = this.#labels[(head + rowIndexes[i]!) % capacity]!;
    }
    for (let s = 0; s < seriesCount; s += 1) {
      const column = this.#columns[s]!;
      const target = data.datasets[s]!.data as (number | null)[];
      target.length = length;
      for (let i = 0; i < length; i += 1) {
        const raw = column[(head + rowIndexes[i]!) % capacity]!;
        target[i] = Number.isNaN(raw) ? null : raw;
      }
    }
    options.model.visualRows = length < count ? rowIndexes : undefined;
    options.model.visualSeries = undefined;
    return true;
  }
}
