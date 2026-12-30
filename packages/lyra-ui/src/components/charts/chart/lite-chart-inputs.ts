import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { collectionTruncationWarningKey, snapshotPublicCollection, warnRejectedEntries, type PublicCollectionSnapshotOptions } from '../../../internal/collection-snapshot.js';
import { getOwnDataDescriptor, readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { getRegisteredLyraLocaleKeys } from '../../../internal/localization-runtime.js';
import { finiteCount } from '../../../internal/numbers.js';
import { boundChartSeriesValues, chartSeriesExtent, chartSeriesValueLimit, isNumericTypedArray, LONG_CHART_SNAPSHOT_CEILINGS, type LyraNumericTypedArray } from './chart-series-bounds.js';
import type { LiteChartHost, LyraLiteChartSeries } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';
import { canUseLiteChartStreamBuffer } from './lite-chart-eligibility.js';
import type { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

type StreamBufferClass = typeof LiteChartStreamBuffer;
let streamBufferClass: StreamBufferClass | undefined;
let streamBufferLoad: Promise<void> | undefined;

/** Loads the ring buffer once per page. Never rejects; a failed load is forgotten, so another chart asks again. */
export function loadLiteChartStreamBuffer(
  load: () => Promise<{ readonly LiteChartStreamBuffer: StreamBufferClass }> = () => import('./lite-chart-stream-buffer.js'),
): Promise<void> {
  return (streamBufferLoad ??= load().then(
    (module) => { streamBufferClass = module.LiteChartStreamBuffer; },
    () => { streamBufferLoad = undefined; },
  ));
}

function safeIsArray(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function normalizeLiteChartSeriesRows(value: unknown): readonly LyraLiteChartSeries[] {
  if (!Array.isArray(value)) return Object.freeze([]);
  const rows: LyraLiteChartSeries[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const hasData = Array.isArray(record['data']) || isNumericTypedArray(record['data']);
    const hasPoints = Array.isArray(record['points']);
    if (!hasData && !hasPoints) continue;
    if (hasData) rows.push(entry as LyraLiteChartSeries);
    else rows.push(Object.freeze({ ...(entry as object), data: Object.freeze([]) }) as unknown as LyraLiteChartSeries);
  }
  return Object.freeze(rows);
}

function hasAnyTypedArraySeries(value: unknown): boolean {
  try {
    if (!Array.isArray(value)) return false;
    const count = Math.min(readOwnArrayLength(value) ?? 0, PUBLIC_COLLECTION_ENTRY_LIMIT);
    for (let i = 0; i < count; i += 1) {
      const series = readOwnDataValue(value, String(i));
      if (typeof series === 'object' && series !== null && isNumericTypedArray(readOwnDataValue(series, 'data'))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function shiftTypedArray(data: LyraNumericTypedArray, delta: number): LyraNumericTypedArray {
  const Ctor = data instanceof Float32Array ? Float32Array : Float64Array;
  if (delta >= 0) {
    return data.slice(Math.min(delta, data.length));
  }
  const pad = -delta;
  const next = new Ctor(pad + data.length);
  next.fill(Number.NaN, 0, pad);
  next.set(data, pad);
  return next;
}

/** Align the retained label and dataset windows while their source arrays change independently. */
export class LiteChartInputs {
  constructor(private readonly host: LiteChartHost, private readonly model: LiteChartModel) {}

  _labels: readonly string[] = Object.freeze([]);
  labelsTruncated = false;
  _datasets: readonly LyraLiteChartSeries[] = Object.freeze([]);
  datasetsTruncated = false;
  hasTypedArrayData = false;
  streamBuffer?: LiteChartStreamBuffer;
  #streamBufferRequested = false;
  readonly datasetsSources = new CollectionSourceTracker();

  /** Materializes any active ring-buffer streams back into owned snapshots and clears the buffer. */
  materializeStreamBuffer(keepLabels: boolean, keepDatasets: boolean): void {
    const buffer = this.streamBuffer;
    if (!buffer) return;
    this.streamBuffer = undefined;
    if (keepLabels) {
      const labels = buffer.materializeLabels();
      this._labels = labels;
      this.#labelsExtent = labels.length;
      this.offsets.labels = 0;
      this.labelsTruncated = false;
      this.sources.delete('labels');
    }
    if (keepDatasets) {
      const datasets = buffer.materializeDatasets();
      const previous = this._datasets;
      this._datasets = datasets;
      this.hasTypedArrayData = buffer.hasTypedArrayData;
      this.seriesExtent = { count: datasets.length, domain: buffer.count };
      this.offsets.datasets = 0;
      this.datasetsTruncated = false;
      this.sources.delete('datasets');
      this.datasetsSources.isRebind('datasets', datasets, previous);
    }
    this.admission = this.mode().key;
  }

  /** Synchronizes admission bookkeeping after a ring-buffer append without materializing snapshots. */
  recordStreamBufferState(buffer: LiteChartStreamBuffer): void {
    this.streamBuffer = buffer;
    this.hasTypedArrayData = buffer.hasTypedArrayData;
    this.#labelsExtent = buffer.count;
    this.seriesExtent = { count: buffer.seriesCount, domain: buffer.count };
    this.offsets.labels = 0;
    this.offsets.datasets = 0;
    this.labelsTruncated = false;
    this.datasetsTruncated = false;
    this.admission = this.mode().key;
    this.sources.delete('labels');
    this.sources.delete('datasets');
  }

  /** The bound and retained end that `labels` and `datasets` were last admitted with. */
  admission = '';
  /** The last assigned caller arrays, kept weakly so a mode change can admit them again. */
  readonly sources = new Map<'labels' | 'datasets', WeakRef<object>>();
  /** Length of the last assigned `labels`, and series count and longest series of `datasets`. */
  #labelsExtent = 0;
  seriesExtent = { count: 0, domain: 0 };
  /** Leading categories each input dropped while keeping its newest entries. Both match, so labels
   *  and every series stay aligned by category. */
  readonly offsets = { labels: 0, datasets: 0 };

  /** Whether the current modes admit a long history, and which end of a longer input they keep. */
  mode(): { long: boolean; retain: 'oldest' | 'newest'; key: string } {
    const long = this.host.zoomable || this.host.withOverview;
    // Chronological inputs retain the newest entries.
    const retain = this.host.followLatest || this.host.timeAxis ? 'newest' : 'oldest';
    return { long, retain, key: `${long}:${retain}` };
  }

  /** Values one series keeps under the current modes (labels never keep more). */
  #seriesValueBound(): number {
    return chartSeriesValueLimit(this.seriesExtent.count, 1, this.mode().long);
  }

  /** Leading categories that labels and every series drop together to keep the newest entries. */
  #newestOffset(): number {
    if (this.mode().retain !== 'newest') return 0;
    return Math.max(0, Math.max(this.#labelsExtent, this.seriesExtent.domain) - this.#seriesValueBound());
  }

  /** Whether admitting the last assigned input under the current modes drops any of it. */
  #trims(name: 'labels' | 'datasets'): boolean {
    if (this.#newestOffset() > 0) return true;
    const long = this.mode().long;
    return name === 'labels'
      ? this.#labelsExtent > (long ? LONG_CHART_SNAPSHOT_CEILINGS.entries : PUBLIC_COLLECTION_ENTRY_LIMIT)
      : this.seriesExtent.count > PUBLIC_COLLECTION_ENTRY_LIMIT || this.seriesExtent.domain > this.#seriesValueBound();
  }

  #rememberSource(name: 'labels' | 'datasets', value: unknown): void {
    if (typeof value === 'object' && value !== null && typeof WeakRef === 'function') {
      this.sources.set(name, new WeakRef(value));
    } else {
      this.sources.delete(name);
    }
  }

  #snapshotOptions(name: 'labels' | 'datasets', onTruncate?: PublicCollectionSnapshotOptions['onTruncate']): PublicCollectionSnapshotOptions {
    const mode = this.mode();
    this.admission = mode.key;
    return {
      retain: mode.retain,
      onReject: report => warnRejectedEntries(this.host, name, report),
      ...(mode.long ? { ceilings: LONG_CHART_SNAPSHOT_CEILINGS } : {}),
      ...(onTruncate ? { onTruncate } : {}),
    };
  }

  admitLabels(value: unknown): void {
    const list = safeIsArray(value) ? value : undefined;
    this.#labelsExtent = list ? readOwnArrayLength(list) ?? 0 : 0;
    const offset = list ? Math.min(this.#newestOffset(), this.#labelsExtent) : 0;
    const source = list && offset > 0
      ? Array.from({ length: this.#labelsExtent - offset }, (_, entry) => readOwnDataValue(list, String(entry + offset)))
      : value;
    let truncated = offset > 0;
    const options = this.#snapshotOptions('labels', () => { truncated = true; });
    // Once labels were cut, that is what the warning tells.
    const snapshot = snapshotPublicCollection(source, this.host.ownerDocument?.defaultView, truncated ? { ...options, onReject: undefined } : options);
    this.labelsTruncated = truncated;
    if (truncated && DEV_DIAGNOSTICS) {
      devWarnOnce(collectionTruncationWarningKey(this.host.localName, 'labels'),
        `<${this.host.localName}>: 'labels' exceeded its entry bound and kept only its ${this.mode().retain} entries.`);
    }
    this._labels = safeIsArray(snapshot) ? snapshot as readonly string[] : Object.freeze([]);
    // The shared offset, even where it passes the end of a shorter `labels`.
    this.offsets.labels = this.#newestOffset();
    this.#rememberSource('labels', value);
    this.#align('datasets');
  }

  admitDatasets(value: unknown): void {
    const mode = this.mode();
    this.seriesExtent = chartSeriesExtent(value);
    const offset = this.#newestOffset();
    this.model.polarScale = undefined;
    if (hasAnyTypedArraySeries(value)) {
      this.#admitTypedDatasets(value as readonly unknown[], mode, offset);
      this.offsets.datasets = offset;
      this.#rememberSource('datasets', value);
      this.#align('labels');
      return;
    }
    this.hasTypedArrayData = false;
    const bounded = boundChartSeriesValues(value, 1, { ...mode, offset });
    this.datasetsTruncated = bounded !== undefined;
    const options = this.#snapshotOptions('datasets');
    const snapped = snapshotPublicCollection(
      bounded ?? value,
      this.host.ownerDocument?.defaultView,
      {
        ...options,
        onReject: bounded ? undefined : options.onReject,
        onResult: result => { this.datasetsTruncated ||= result.truncated; },
      },
    );
    this._datasets = normalizeLiteChartSeriesRows(snapped);
    this.offsets.datasets = offset;
    this.#rememberSource('datasets', value);
    this.#align('labels');
  }

  #admitTypedDatasets(
    value: readonly unknown[],
    mode: { long: boolean; retain: 'oldest' | 'newest'; key: string },
    offset: number,
  ): void {
    const rawCount = readOwnArrayLength(value) ?? 0;
    const count = Math.min(rawCount, PUBLIC_COLLECTION_ENTRY_LIMIT);
    const limit = chartSeriesValueLimit(count, 1, mode.long);
    const newest = mode.retain === 'newest';
    const common = newest ? Math.max(0, Math.floor(offset)) : 0;
    let rejected = 0;
    // Each series is read on its own; the warning counts them together.
    const options = { ...this.#snapshotOptions('datasets'), onReject: () => { rejected += 1; } };
    const view = this.host.ownerDocument?.defaultView;
    let truncated = rawCount > count;
    const rows: LyraLiteChartSeries[] = [];
    for (let i = 0; i < count; i += 1) {
      const series = readOwnDataValue(value, String(i));
      if (typeof series !== 'object' || series === null || Array.isArray(series)) continue;
      const rawData = readOwnDataValue(series, 'data');
      if (isNumericTypedArray(rawData)) {
        const len = rawData.length;
        const seriesOffset = newest ? Math.min(common, len) : 0;
        const kept = Math.min(limit, Math.max(0, len - seriesOffset));
        if (seriesOffset > 0 || kept < len) truncated = true;
        const detached = rawData.slice(seriesOffset, seriesOffset + kept);
        const meta: Record<string, unknown> = {};
        for (const key of Object.keys(series)) {
          if (key === 'data') continue;
          const desc = getOwnDataDescriptor(series, key);
          if (typeof desc !== 'object') continue;
          if (key === 'colors' && Array.isArray(desc.value)) {
            const rawColors = desc.value;
            const rawColorsLen = readOwnArrayLength(rawColors) ?? 0;
            if (seriesOffset > 0 || rawColorsLen > kept) {
              const colorsLen = Math.max(0, Math.min(kept, rawColorsLen - seriesOffset));
              meta[key] = Array.from({ length: colorsLen }, (_, idx) => readOwnDataValue(rawColors, String(idx + seriesOffset)));
              truncated = true;
            } else {
              meta[key] = rawColors;
            }
          } else {
            meta[key] = desc.value;
          }
        }
        const snappedMeta = snapshotPublicCollection(meta, view, {
          ...options,
          onReject: undefined, // the series itself stays, so it is not left out
          onResult: result => { truncated ||= result.truncated; },
        });
        const cleanMeta = typeof snappedMeta === 'object' && snappedMeta !== null && !Array.isArray(snappedMeta)
          ? snappedMeta as Record<string, unknown>
          : {};
        rows.push(Object.freeze({ label: '', ...cleanMeta, data: detached }) as unknown as LyraLiteChartSeries);
        continue;
      }
      const rawPoints = readOwnDataValue(series, 'points');
      if (!Array.isArray(rawData) && !Array.isArray(rawPoints)) continue;
      const single = [series];
      const bounded = boundChartSeriesValues(single, 1, { ...mode, offset: common, seriesCount: count });
      if (bounded) truncated = true;
      const snapped = snapshotPublicCollection(bounded ?? single, view, {
        ...options,
        onResult: result => { truncated ||= result.truncated; },
      });
      const normalized = normalizeLiteChartSeriesRows(snapped);
      if (normalized[0]) rows.push(normalized[0]);
    }
    if (rejected && !truncated) warnRejectedEntries(this.host, 'datasets', { kept: mode.retain, retained: rawCount - rejected, source: rawCount });
    if (truncated && DEV_DIAGNOSTICS) {
      devWarnOnce('lr-chart-series-cap', newest
        ? 'A chart series past the value bound kept only its newest values.'
        : 'A chart series past the value bound kept only its first values.');
    }
    this.hasTypedArrayData = true;
    this.datasetsTruncated = truncated;
    this._datasets = Object.freeze(rows);
  }

  /** Appends one category either via the O(1) columnar ring buffer or owned snapshot fallback. */
  appendCategory(
    label: string,
    values: (number | null)[],
    maxPoints: number,
    onSnapshotAppend?: () => void,
  ): { readonly usedStream: boolean; readonly priorCount: number; readonly retained: number; readonly dropped: number } {
    const existing = this.streamBuffer;
    let priorCount = existing ? existing.count : this._labels.length;
    if (!existing) {
      for (const series of this._datasets) {
        if (series.data.length > priorCount) priorCount = series.data.length;
      }
    }
    const bound = chartSeriesValueLimit(
      existing ? existing.seriesCount : this._datasets.length,
      1,
      this.mode().long,
    );
    const requested = Math.max(0, finiteCount(maxPoints, 0));
    const limit = requested > 0 ? Math.min(requested, bound) : bound;
    const streamCapacity = existing
      ? limit
      : canUseLiteChartStreamBuffer(this.host, this.model, maxPoints, priorCount);

    let buffer = existing;
    if (streamCapacity > 0) {
      if (buffer) {
        if (buffer.capacity !== streamCapacity) buffer = buffer.resize(streamCapacity);
      } else if (streamBufferClass) {
        buffer = new streamBufferClass(streamCapacity, this._labels, this._datasets);
      } else if (!this.#streamBufferRequested) {
        // Until it is there, and for good when it cannot load, the snapshot path below keeps the
        // same data. One request per chart: a stream must not repeat a failing one on every tick.
        this.#streamBufferRequested = true;
        void loadLiteChartStreamBuffer();
      }
    }
    if (buffer) {
      const { dropped: pushDropped, count } = buffer.push(label, values, this.host.ownerDocument?.defaultView);
      const dropped = Math.max(pushDropped, priorCount + 1 - count);
      this.recordStreamBufferState(buffer);
      if (
        dropped > 0 &&
        (this.host.selectedIndices.length ||
          this.host.missingCategories.length ||
          this.host.categoryBands.length ||
          this.host.annotations.length)
      ) {
        this.shiftIndexes(dropped);
      }
      return { usedStream: true, priorCount, retained: count, dropped };
    }

    onSnapshotAppend?.();
    let domainLength = this._labels.length;
    for (const series of this._datasets) domainLength = Math.max(domainLength, series.data.length);
    const retained = Math.min(domainLength + 1, limit);
    const start = domainLength + 1 - retained;
    const previousLabels = this._labels;
    const labels = new Array<string>(retained);
    for (let i = 0; i < retained - 1; i++) labels[i] = previousLabels[start + i] ?? '';
    labels[retained - 1] = typeof label === 'string'
      ? label
      : snapshotPublicCollection(label, this.host.ownerDocument?.defaultView) as string;
    this.seriesExtent = { count: this._datasets.length, domain: retained };
    this.setAppendedLabels(Object.freeze(labels));
    this.offsets.datasets = 0;
    this.sources.delete('datasets');
    this.host.requestUpdate('labels', previousLabels);
    const previous = this._datasets;
    this._datasets = Object.freeze(previous.map((series, index) => {
      const rawNext = values[index] ?? null;
      const nextValue = rawNext === null || typeof rawNext === 'number'
        ? rawNext
        : snapshotPublicCollection(rawNext, this.host.ownerDocument?.defaultView) as number | null;
      const colors = start && Array.isArray(series.colors) ? Object.freeze(series.colors.slice(start)) : series.colors;
      if (isNumericTypedArray(series.data)) {
        const Ctor = series.data instanceof Float32Array ? Float32Array : Float64Array;
        const nextTyped = new Ctor(retained);
        const copyLen = Math.max(0, Math.min(retained - 1, series.data.length - start));
        if (copyLen > 0) nextTyped.set(series.data.subarray(start, start + copyLen), 0);
        if (copyLen < retained - 1) nextTyped.fill(Number.NaN, copyLen, retained - 1);
        nextTyped[retained - 1] = typeof nextValue === 'number' && Number.isFinite(nextValue) ? nextValue : Number.NaN;
        return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: nextTyped });
      }
      const data = new Array<number | null>(retained);
      for (let i = 0; i < retained - 1; i++) data[i] = start + i < series.data.length ? series.data[start + i]! : null;
      data[retained - 1] = nextValue;
      return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: Object.freeze(data) });
    }));
    this.datasetsSources.isRebind('datasets', this._datasets, previous);
    this.datasetsTruncated = false;
    this.host.requestUpdate('datasets', previous);
    if (start > 0) this.shiftIndexes(start);
    return { usedStream: false, priorCount, retained, dropped: start };
  }

  /** Commits an already-owned frozen labels array produced by `appendData()` without re-walking descriptors. */
  setAppendedLabels(labels: readonly string[]): void {
    const previous = this._labels;
    this._labels = labels;
    this.#labelsExtent = labels.length;
    this.offsets.labels = 0;
    this.labelsTruncated = false;
    this.admission = this.mode().key;
    this.sources.delete('labels');
    this.datasetsSources.isRebind('labels', labels, previous);
  }

  // Realign to the new offset using the retained source or trim and pad the snapshot with blank labels and null
  // values.
  #align(name: 'labels' | 'datasets'): void {
    const offset = this.#newestOffset();
    const delta = offset - this.offsets[name];
    if (delta === 0) return;
    const source = this.sources.get(name)?.deref();
    if (!source && (name === 'labels' ? this._labels : this._datasets).length === 0) {
      this.offsets[name] = offset;
      return;
    }
    if (name === 'labels') {
      const previous = this._labels;
      if (source) {
        this.admitLabels(source);
      } else {
        this._labels = Object.freeze([...Array.from({ length: Math.max(0, -delta) }, () => ''), ...previous.slice(Math.max(0, delta))]);
        this.offsets.labels = offset;
        this.labelsTruncated = true;
      }
      this.host.requestUpdate('labels', previous);
    } else {
      const previous = this._datasets;
      if (source) {
        this.admitDatasets(source);
      } else {
        const shift = <T>(values: readonly T[], blank: T): readonly T[] =>
          Object.freeze([...Array.from({ length: Math.max(0, -delta) }, () => blank), ...values.slice(Math.max(0, delta))]);
        this._datasets = Object.freeze(previous.map(series => Object.freeze({
          ...series,
          ...(Array.isArray(series.colors) ? { colors: shift(series.colors, '') } : {}),
          data: isNumericTypedArray(series.data) ? shiftTypedArray(series.data, delta) : shift(series.data, null),
        })));
        this.datasetsSources.isRebind('datasets', this._datasets, previous);
        this.offsets.datasets = offset;
        this.datasetsTruncated = true;
      }
      this.host.requestUpdate('datasets', previous);
    }
  }

  /** Re-admits trimmed inputs after `zoomable`, `with-overview`, `follow-latest` or `time-axis`
   *  changed their bound. */
  readmit(): void {
    if (this.mode().key === this.admission) return;
    if (this.streamBuffer) this.materializeStreamBuffer(true, true);
    const beforeDatasets = this._datasets;
    for (const name of ['labels', 'datasets'] as const) {
      if (name === 'datasets' && this._datasets !== beforeDatasets) continue;
      const truncated = name === 'labels' ? this.labelsTruncated : this.datasetsTruncated;
      if (!truncated && !this.#trims(name) && this.offsets[name] === 0) continue;
      const source = this.sources.get(name)?.deref();
      if (!source) continue;
      if (name === 'labels') {
        const previous = this._labels;
        this.admitLabels(source);
        this.host.requestUpdate('labels', previous);
      } else {
        const previous = this._datasets;
        this.admitDatasets(source);
        this.host.requestUpdate('datasets', previous);
      }
    }
  }

  /**
   * Shift numeric category references after append drops a prefix. Preserve names and IDs, removing only
   * entries entirely outside the retained range.
   */
  shiftIndexes(dropped: number): void {
    const { host } = this;
    const shift = (value: number) => value - dropped;
    if (host.selectedIndices.some(index => typeof index === 'number')) {
      host.selectedIndices = host.selectedIndices
        .filter(index => typeof index === 'number' && Number.isFinite(index) && index >= dropped)
        .map(shift);
    }
    if (Array.isArray(host.missingCategories) && host.missingCategories.some(entry => typeof entry === 'number')) {
      host.missingCategories = host.missingCategories.flatMap(entry =>
        typeof entry !== 'number' ? [entry] : entry >= dropped ? [shift(entry)] : []);
    }
    if (Array.isArray(host.categoryBands) && host.categoryBands.some(band => typeof band?.start === 'number' || typeof band?.end === 'number')) {
      host.categoryBands = host.categoryBands.flatMap(band => {
        if (!band || (typeof band.start !== 'number' && typeof band.end !== 'number')) return [band];
        if (typeof band.end === 'number' && band.end < dropped) return [];
        return [{
          ...band,
          ...(typeof band.start === 'number' ? { start: Math.max(0, shift(band.start)) } : {}),
          ...(typeof band.end === 'number' ? { end: shift(band.end) } : {}),
        }];
      });
    }
    const annotations = this.model.resolvedAnnotations();
    if (annotations.some(annotation => annotation.axis === 'x')) {
      host.annotations = annotations.flatMap(annotation => {
        if (annotation.axis !== 'x') return [annotation];
        if (annotation.value !== undefined) {
          return annotation.value < dropped ? [] : [{ ...annotation, value: shift(annotation.value) }];
        }
        if (annotation.to === undefined || annotation.from === undefined || annotation.to < dropped) return [];
        return [{ ...annotation, from: shift(annotation.from), to: shift(annotation.to) }];
      });
    }
  }
}

/** Whether the application translated the general limit message but not the chart's own `key`. */
export function overridesSharedInputLimit(strings: object, locale: string, key: string): boolean {
  if (Object.hasOwn(strings, key)) return false;
  if (Object.hasOwn(strings, 'chartInputLimit')) return true;
  for (let tag = locale; tag; tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-')))) {
    const registered = getRegisteredLyraLocaleKeys(tag);
    if (registered.includes(key)) return false;
    if (registered.includes('chartInputLimit')) return true;
  }
  const english = getRegisteredLyraLocaleKeys('en');
  return english.includes('chartInputLimit') && !english.includes(key);
}
