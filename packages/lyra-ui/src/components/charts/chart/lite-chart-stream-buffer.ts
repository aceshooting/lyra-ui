import { snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { finiteCount } from '../../../internal/numbers.js';
import {
  chartSeriesValueLimit,
  isNumericTypedArray,
  type LyraNumericTypedArray,
} from './chart-series-bounds.js';
import { MAX_LITE_CHART_RECORDS, normalizeChartRecordLimit, scanSeriesExtrema, type SeriesExtrema } from './chart-table-sampling.js';
import type { LiteChartHost, LyraLiteChartScale, LyraLiteChartSeries, LyraLiteChartType } from './lite-chart-host.js';
import { niceDomain } from './lite-chart-scale.js';

type StorageKind = 'f64' | 'f32' | 'array';

const BLOCK_SHIFT = 8;
const BLOCK_SIZE = 1 << BLOCK_SHIFT;
const EMPTY_DATA = Object.freeze([]);
const MAX_KNOWN_EXTREMA = 4_096;

interface SeriesBlockIndex {
  readonly blockMin: Float64Array;
  readonly blockMax: Float64Array;
  readonly blockCount: Uint16Array;
  globalMin: number;
  globalMax: number;
  globalFinite: number;
}

/**
 * Returns the bounded ring-buffer capacity when `<lr-lite-chart>.appendData()` can stream through
 * a zero-copy columnar ring buffer, or `0` when the chart must use the standard append path.
 */
export function canUseLiteChartStreamBuffer(
  host: Pick<LiteChartHost, 'datasets' | 'zoomable' | 'withOverview'>,
  model: { readonly polar: boolean; readonly type: LyraLiteChartType; readonly preparedActive: boolean },
  maxPoints: number,
  domainLength: number,
): number {
  if (model.preparedActive) return 0;
  if (model.polar || model.type === 'scatter') return 0;
  const datasets = host.datasets;
  if (datasets.length === 0) return 0;
  for (let i = 0; i < datasets.length; i += 1) {
    const series = datasets[i]!;
    if (Array.isArray(series.colors) || Array.isArray(series.points)) return 0;
  }
  const long = host.zoomable || host.withOverview;
  const bound = chartSeriesValueLimit(datasets.length, 1, long);
  const requested = Math.max(0, finiteCount(maxPoints, 0));
  if (requested > 0) return Math.min(requested, bound);
  // Keep small unbounded charts lightweight; switch to the ring buffer once streams grow large.
  return domainLength >= BLOCK_SIZE ? bound : 0;
}

/** Joins the extrema of two adjacent ranges. */
function mergeExtrema(head: SeriesExtrema, tail: SeriesExtrema): SeriesExtrema {
  const lower = tail.min < head.min ? tail : head;
  const upper = tail.max >= head.max && tail.max >= tail.min ? tail : head;
  return { min: lower.min, max: upper.max, minIndex: lower.minIndex, maxIndex: upper.maxIndex, gap: head.gap ?? tail.gap };
}

function createSeriesBlockIndex(capacity: number): SeriesBlockIndex {
  const blocks = Math.max(1, Math.ceil(capacity / BLOCK_SIZE));
  const blockMin = new Float64Array(blocks);
  const blockMax = new Float64Array(blocks);
  blockMin.fill(Number.POSITIVE_INFINITY);
  blockMax.fill(Number.NEGATIVE_INFINITY);
  return {
    blockMin,
    blockMax,
    blockCount: new Uint16Array(blocks),
    globalMin: Number.POSITIVE_INFINITY,
    globalMax: Number.NEGATIVE_INFINITY,
    globalFinite: 0,
  };
}

function readNumericValue(values: unknown, index: number, ownerView?: Window | null): number {
  if (!Array.isArray(values) || index >= values.length) return Number.NaN;
  const descriptor = getOwnDataDescriptor(values, String(index));
  if (
    descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
    descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
  ) {
    return Number.NaN;
  }
  const raw = descriptor.value;
  if (raw === null || raw === undefined) return Number.NaN;
  const value = typeof raw === 'number' ? raw : snapshotPublicCollection(raw, ownerView);
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
}

/**
 * Pre-allocated columnar ring buffer for high-frequency streaming updates on `<lr-lite-chart>`.
 *
 * Stores numeric series columns in fixed typed-array rings (`NaN` represents missing values) and
 * maintains a 256-slot block min/max index so `appendData()` runs in O(seriesCount) with zero
 * full-array copies, while lazy getters materialize frozen snapshots only when read.
 */
export class LiteChartStreamBuffer {
  readonly capacity: number;
  readonly seriesCount: number;
  readonly hasTypedArrayData: boolean;
  readonly #baseSeries: readonly LyraLiteChartSeries[];
  readonly #metaSeries: readonly LyraLiteChartSeries[];
  readonly #storageKinds: readonly StorageKind[];
  readonly #labels: string[];
  readonly #columns: LyraNumericTypedArray[];
  readonly #blocks: SeriesBlockIndex[];
  #head = 0;
  /** Points evicted so far: a logical index plus this is the point's position in the whole stream. */
  #dropped = 0;
  readonly #extrema = new Map<string, SeriesExtrema & { readonly to: number }>();
  #count = 0;
  #generation = 1;
  #labelsCache?: { generation: number; value: readonly string[] };
  #seriesCache?: { generation: number; value: readonly LyraLiteChartSeries[] };

  constructor(
    capacity: number,
    initialLabels: readonly string[],
    baseSeries: readonly LyraLiteChartSeries[],
    storageKinds?: readonly StorageKind[],
  ) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.seriesCount = baseSeries.length;
    this.#baseSeries = baseSeries;
    this.#storageKinds = storageKinds ?? baseSeries.map((series): StorageKind => (
      series.data instanceof Float32Array
        ? 'f32'
        : series.data instanceof Float64Array
          ? 'f64'
          : 'array'
    ));
    this.hasTypedArrayData = this.#storageKinds.some((kind) => kind !== 'array');
    this.#metaSeries = Object.freeze(
      baseSeries.map((series) => Object.freeze({ ...series, data: EMPTY_DATA })),
    );
    this.#labels = new Array<string>(this.capacity);
    this.#columns = this.#storageKinds.map((kind) =>
      kind === 'f32' ? new Float32Array(this.capacity) : new Float64Array(this.capacity),
    );
    this.#blocks = Array.from({ length: this.seriesCount }, () => createSeriesBlockIndex(this.capacity));

    let domainLength = initialLabels.length;
    for (let s = 0; s < this.seriesCount; s += 1) {
      const length = baseSeries[s]!.data.length;
      if (length > domainLength) domainLength = length;
    }
    const keep = Math.min(domainLength, this.capacity);
    const start = domainLength - keep;
    for (let i = 0; i < keep; i += 1) {
      const raw = initialLabels[start + i];
      this.#labels[i] = typeof raw === 'string' ? raw : '';
    }
    for (let s = 0; s < this.seriesCount; s += 1) {
      const source = baseSeries[s]!.data;
      const column = this.#columns[s]!;
      const index = this.#blocks[s]!;
      const typed = isNumericTypedArray(source);
      const sourceLen = source.length;
      for (let i = 0; i < keep; i += 1) {
        const srcIdx = start + i;
        let numeric = Number.NaN;
        if (srcIdx < sourceLen) {
          const raw = source[srcIdx];
          if (typed) {
            numeric = Number.isFinite(raw as number) ? (raw as number) : Number.NaN;
          } else if (typeof raw === 'number' && Number.isFinite(raw)) {
            numeric = raw;
          }
        }
        column[i] = numeric;
        const stored = column[i]!;
        if (Number.isFinite(stored)) {
          const b = i >>> BLOCK_SHIFT;
          index.blockCount[b] = index.blockCount[b]! + 1;
          index.globalFinite += 1;
          if (stored < index.blockMin[b]!) index.blockMin[b] = stored;
          if (stored > index.blockMax[b]!) index.blockMax[b] = stored;
          if (stored < index.globalMin) index.globalMin = stored;
          if (stored > index.globalMax) index.globalMax = stored;
        }
      }
    }
    this.#head = 0;
    this.#count = keep;
  }

  get count(): number {
    return this.#count;
  }

  get head(): number {
    return this.#head;
  }

  get generation(): number {
    return this.#generation;
  }

  /** Lightweight frozen metadata list (without cloning series payloads). */
  seriesMetaList(): readonly LyraLiteChartSeries[] {
    return this.#metaSeries;
  }

  rawColumn(seriesIndex: number): LyraNumericTypedArray {
    return this.#columns[seriesIndex]!;
  }

  labelAt(logicalIndex: number): string {
    if (logicalIndex < 0 || logicalIndex >= this.#count) return '';
    return this.#labels[(this.#head + logicalIndex) % this.capacity] ?? '';
  }

  valueAt(seriesIndex: number, logicalIndex: number): number | null {
    if (logicalIndex < 0 || logicalIndex >= this.#count) return null;
    const col = this.#columns[seriesIndex];
    if (!col) return null;
    const raw = col[(this.#head + logicalIndex) % this.capacity]!;
    return Number.isFinite(raw) ? raw : null;
  }

  /** Extreme rows of one series in the logical range `[start, end)`, read from the ring in place. A
   *  window that slid since the last call reads only the new points, unless an extreme left it. */
  extremaAt(seriesIndex: number, start: number, end: number, shift = 0): SeriesExtrema {
    const key = `${seriesIndex}:${start}:${end}`;
    const from = this.#dropped + start;
    const to = this.#dropped + end;
    const known = this.#extrema.get(key);
    const reusable = known && known.to >= from &&
      Math.min(known.minIndex, known.maxIndex, known.gap ?? Number.POSITIVE_INFINITY) >= from;
    const found = !reusable ? this.#scan(seriesIndex, from, to)
      : known.to === to ? known : mergeExtrema(known, this.#scan(seriesIndex, known.to, to));
    if (found !== known) {
      if (this.#extrema.size >= MAX_KNOWN_EXTREMA) this.#extrema.clear();
      this.#extrema.set(key, { ...found, to });
    }
    const offset = shift - this.#dropped;
    return { min: found.min, max: found.max, minIndex: found.minIndex + offset, maxIndex: found.maxIndex + offset,
      gap: found.gap === undefined ? undefined : found.gap + offset };
  }

  /** Scans points by their position in the whole stream, dropped points included. */
  #scan(seriesIndex: number, from: number, to: number): SeriesExtrema {
    const column = this.#columns[seriesIndex]!;
    const physical = from % this.capacity;
    const wrapped = physical + (to - from) - this.capacity;
    const head = scanSeriesExtrema(column, physical, Math.min(this.capacity, physical + (to - from)), from - physical);
    return wrapped > 0 ? mergeExtrema(head, scanSeriesExtrema(column, 0, wrapped, to - wrapped)) : head;
  }

  /** Returns the combined finite `[lo, hi]` bounds across `seriesIndexes` in O(seriesIndexes.length). */
  domainMinMax(seriesIndexes: readonly number[]): { lo: number; hi: number; hasFinite: boolean } {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < seriesIndexes.length; i += 1) {
      const idx = this.#blocks[seriesIndexes[i]!];
      if (!idx || idx.globalFinite === 0) continue;
      if (idx.globalMin < lo) lo = idx.globalMin;
      if (idx.globalMax > hi) hi = idx.globalMax;
    }
    return { lo, hi, hasFinite: Number.isFinite(lo) && Number.isFinite(hi) };
  }

  #recomputeBlock(seriesIndex: number, blockIndex: number, recomputeGlobal: boolean): void {
    const col = this.#columns[seriesIndex]!;
    const idx = this.#blocks[seriesIndex]!;
    const start = blockIndex << BLOCK_SHIFT;
    const end = Math.min(this.capacity, start + BLOCK_SIZE);
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = start; i < end; i += 1) {
      const v = col[i]!;
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    idx.blockMin[blockIndex] = min;
    idx.blockMax[blockIndex] = max;
    if (!recomputeGlobal) return;
    let gMin = Number.POSITIVE_INFINITY;
    let gMax = Number.NEGATIVE_INFINITY;
    const numBlocks = idx.blockCount.length;
    for (let b = 0; b < numBlocks; b += 1) {
      if (idx.blockCount[b] === 0) continue;
      const bMin = idx.blockMin[b]!;
      const bMax = idx.blockMax[b]!;
      if (bMin < gMin) gMin = bMin;
      if (bMax > gMax) gMax = bMax;
    }
    idx.globalMin = gMin;
    idx.globalMax = gMax;
  }

  /** Appends one category in O(seriesCount) with zero full-array copies. */
  push(label: string, values: unknown, ownerView?: Window | null): { dropped: number; count: number } {
    const safeLabel = typeof label === 'string'
      ? label
      : (() => {
          const snapped = snapshotPublicCollection(label, ownerView);
          return typeof snapped === 'string' ? snapped : '';
        })();
    const evicting = this.#count >= this.capacity;
    let writeIndex: number;
    if (!evicting) {
      writeIndex = (this.#head + this.#count) % this.capacity;
      this.#count += 1;
    } else {
      writeIndex = this.#head;
      this.#head = (this.#head + 1) % this.capacity;
      this.#dropped += 1;
    }
    this.#labels[writeIndex] = safeLabel;
    const blockIndex = writeIndex >>> BLOCK_SHIFT;

    for (let s = 0; s < this.seriesCount; s += 1) {
      const col = this.#columns[s]!;
      const idx = this.#blocks[s]!;
      const oldVal = evicting ? col[writeIndex]! : Number.NaN;
      const oldFinite = evicting && Number.isFinite(oldVal);
      const nextVal = readNumericValue(values, s, ownerView);
      col[writeIndex] = nextVal;
      const stored = col[writeIndex]!;
      const newFinite = Number.isFinite(stored);

      if (oldFinite) {
        idx.blockCount[blockIndex] = idx.blockCount[blockIndex]! - 1;
        idx.globalFinite -= 1;
      }
      if (newFinite) {
        idx.blockCount[blockIndex] = idx.blockCount[blockIndex]! + 1;
        idx.globalFinite += 1;
      }

      const evictedBlockExtreme =
        oldFinite && (oldVal === idx.blockMin[blockIndex] || oldVal === idx.blockMax[blockIndex]);
      if (evictedBlockExtreme) {
        const evictedGlobalExtreme = oldVal === idx.globalMin || oldVal === idx.globalMax;
        this.#recomputeBlock(s, blockIndex, evictedGlobalExtreme);
        if (!evictedGlobalExtreme && newFinite) {
          if (stored < idx.globalMin) idx.globalMin = stored;
          if (stored > idx.globalMax) idx.globalMax = stored;
        }
      } else if (newFinite) {
        if (stored < idx.blockMin[blockIndex]!) idx.blockMin[blockIndex] = stored;
        if (stored > idx.blockMax[blockIndex]!) idx.blockMax[blockIndex] = stored;
        if (stored < idx.globalMin) idx.globalMin = stored;
        if (stored > idx.globalMax) idx.globalMax = stored;
      }
    }

    this.#generation += 1;
    return { dropped: evicting ? 1 : 0, count: this.#count };
  }

  /** Creates a resized ring buffer retaining the newest entries up to `nextCapacity`. */
  resize(nextCapacity: number): LiteChartStreamBuffer {
    const target = Math.max(1, Math.floor(nextCapacity));
    const labels = this.materializeLabels();
    const datasets = this.materializeDatasets();
    return new LiteChartStreamBuffer(target, labels, datasets, this.#storageKinds);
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
    this.#labelsCache = { generation: this.#generation, value: out };
    return out;
  }

  /** Materializes immutable series snapshots preserving each series' original storage kind. */
  materializeDatasets(): readonly LyraLiteChartSeries[] {
    if (this.#seriesCache?.generation === this.#generation) return this.#seriesCache.value;
    const count = this.#count;
    const capacity = this.capacity;
    const head = this.#head;
    const firstLen = Math.min(count, capacity - head);
    const secondLen = count - firstLen;
    const out = new Array<LyraLiteChartSeries>(this.seriesCount);
    for (let s = 0; s < this.seriesCount; s += 1) {
      const col = this.#columns[s]!;
      const kind = this.#storageKinds[s]!;
      if (kind === 'f32' || kind === 'f64') {
        const next = kind === 'f32' ? new Float32Array(count) : new Float64Array(count);
        if (firstLen > 0) next.set(col.subarray(head, head + firstLen), 0);
        if (secondLen > 0) next.set(col.subarray(0, secondLen), firstLen);
        out[s] = Object.freeze({ ...this.#baseSeries[s]!, data: next });
      } else {
        const data = new Array<number | null>(count);
        for (let i = 0; i < firstLen; i += 1) {
          const v = col[head + i]!;
          data[i] = Number.isFinite(v) ? v : null;
        }
        for (let i = 0; i < secondLen; i += 1) {
          const v = col[i]!;
          data[firstLen + i] = Number.isFinite(v) ? v : null;
        }
        Object.freeze(data);
        out[s] = Object.freeze({ ...this.#baseSeries[s]!, data });
      }
    }
    Object.freeze(out);
    this.#seriesCache = { generation: this.#generation, value: out };
    return out;
  }
}

/** Whether `<lr-lite-chart>` should use the Canvas 2D mark layer for the current inputs and renderer mode. */
export function isLiteChartCanvasEligible(
  host: LiteChartHost & { readonly loading: boolean },
  model: {
    readonly polar: boolean;
    readonly type: LyraLiteChartType;
    readonly preparedActive: boolean;
    readonly categoryInteraction: boolean;
    zoomWindow(): { readonly start: number; readonly end: number } | null;
    recordCount(): number;
    seriesVisibility(): { readonly indexes: readonly number[] };
  },
  preparedInvalid: boolean,
  hasTypedArrayData: boolean,
): boolean {
  if (host.renderer === 'svg') return false;
  if (host.loading || preparedInvalid) return false;
  if (model.polar || host.layout === 'scroll' || model.preparedActive) return false;
  if (model.type === 'bar' && (host.barX !== undefined || model.categoryInteraction)) return false;
  if (host.renderer === 'canvas') return true;
  const threshold = finiteCount(host.canvasThreshold, 1_000);
  const zoom = model.zoomWindow();
  const windowLen = zoom ? zoom.end - zoom.start + 1 : model.recordCount();
  const visibleSeries = model.seriesVisibility().indexes.length;
  const totalPoints = windowLen * visibleSeries;
  if (totalPoints <= threshold) return false;
  return (
    hasTypedArrayData ||
    threshold !== 1_000 ||
    normalizeChartRecordLimit(host.maxRecords, MAX_LITE_CHART_RECORDS) > threshold ||
    model.type === 'scatter' ||
    (model.type === 'line' && (totalPoints > 10_000 || (!host.zoomable && !host.withOverview && totalPoints > 2_000)))
  );
}

/** Whether a streamed `appendData()` tick can repaint Canvas 2D directly with zero Lit re-render. */
export function canDirectStreamLiteCanvas(
  host: LiteChartHost & { readonly isConnected: boolean; readonly loading: boolean; readonly withLegend: boolean },
  model: {
    readonly preparedActive: boolean;
    effectiveYScale(): LyraLiteChartScale;
    zoomWindow(): { readonly start: number; readonly end: number } | null;
  },
  geom: { readonly kind: 'line' | 'bar' | 'scatter' } | undefined,
  canvasEl: HTMLCanvasElement | undefined,
  preparedInvalid: boolean,
  dataTableVisible: boolean,
): boolean {
  return (
    host.isConnected &&
    geom !== undefined &&
    canvasEl !== undefined &&
    (geom.kind === 'line' || geom.kind === 'bar') &&
    !host.loading &&
    !preparedInvalid &&
    !model.preparedActive &&
    !dataTableVisible &&
    !host.withOverview &&
    model.zoomWindow() === null &&
    (!host.withLegend ||
      host.legendDisplay === 'label' ||
      (host.legendDisplay === 'auto' && !host.formatter && !host.legendText)) &&
    !(typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '') &&
    host.annotations.length === 0 &&
    host.categoryBands.length === 0 &&
    host.missingCategories.length === 0 &&
    host.xRange === null &&
    host.defaultWindow === null &&
    model.effectiveYScale() === 'linear' &&
    (geom.kind !== 'bar' || !host.stacked)
  );
}

/** Computes updated canvas geometry for a streaming ring-buffer frame and reports whether Y ticks changed. */
export function resolveStreamCanvasGeometry<
  T extends {
    readonly kind: 'line' | 'bar' | 'scatter';
    readonly lo: number;
    readonly hi: number;
    readonly endIndex: number;
    readonly plotW: number;
    readonly slot: number;
  },
>(
  geom: T,
  buffer: LiteChartStreamBuffer,
  visibleSeriesIndexes: readonly number[],
  withoutZeroBaseline: boolean,
): { readonly geometry: T; readonly domainChanged: boolean } {
  const bounds = buffer.domainMinMax(visibleSeriesIndexes);
  const domain = niceDomain(
    bounds.hasFinite ? bounds.lo : 0,
    bounds.hasFinite ? bounds.hi : 1,
    !withoutZeroBaseline,
    4,
  );
  const nextEnd = Math.max(0, buffer.count - 1);
  const domainChanged = domain.lo !== geom.lo || domain.hi !== geom.hi;
  if (!domainChanged && nextEnd === geom.endIndex) {
    return { geometry: geom, domainChanged: false };
  }
  return {
    domainChanged,
    geometry: {
      ...geom,
      lo: domain.lo,
      hi: domain.hi,
      endIndex: nextEnd,
      ...(geom.kind === 'bar' && buffer.count > 0 ? { slot: geom.plotW / buffer.count } : {}),
    },
  };
}
