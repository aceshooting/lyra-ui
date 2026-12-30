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

function shiftTypedArray(data: LyraNumericTypedArray, delta: number, limit: number): LyraNumericTypedArray {
  if (!data.length) return data;
  const Ctor = data instanceof Float32Array ? Float32Array : Float64Array;
  if (delta >= 0) {
    return data.slice(delta, delta + limit);
  }
  const pad = Math.min(-delta, limit);
  const next = new Ctor(Math.min(pad + data.length, limit));
  next.fill(Number.NaN, 0, pad);
  next.set(data.subarray(0, next.length - pad), pad);
  return next;
}

type InputName = 'labels' | 'datasets';
type Retain = NonNullable<PublicCollectionSnapshotOptions['retain']>;
type Truncation = Retain | 'mixed' | undefined;
interface HistoryMode {
  readonly long: boolean;
  readonly retain: Retain;
}
interface InputWindow {
  source: WeakRef<object> | undefined;
  mode: HistoryMode;
  offset: number;
  /** Which end was kept. Moving a partial window can leave gaps at both ends. */
  truncated: Truncation;
}

function emptyWindow(): InputWindow {
  return { source: undefined, mode: { long: false, retain: 'oldest' }, offset: 0, truncated: undefined };
}

function combinedTruncation(a: Truncation, b: Truncation): Truncation {
  return a && b && a !== b ? 'mixed' : a ?? b;
}

/** Align the retained label and dataset windows while their source arrays change independently. */
export class LiteChartInputs {
  constructor(private readonly host: LiteChartHost, private readonly model: LiteChartModel) {}

  _labels: readonly string[] = Object.freeze([]);
  _datasets: readonly LyraLiteChartSeries[] = Object.freeze([]);
  hasTypedArrayData = false;
  streamBuffer?: LiteChartStreamBuffer;
  #streamBufferRequested = false;
  readonly #bindings = new CollectionSourceTracker();
  readonly windows = { labels: emptyWindow(), datasets: emptyWindow() };
  #labelsExtent = 0;
  #seriesExtent = { count: 0, domain: 0 };

  #record(name: InputName, mode: HistoryMode, offset = 0, truncated?: Truncation, source?: WeakRef<object>): void {
    const window = this.windows[name];
    window.source = source;
    window.mode = mode;
    window.offset = offset;
    window.truncated = truncated;
  }

  /** The visible notice and the announcement describe only inputs that actually lost entries. */
  get limitState(): Truncation {
    return combinedTruncation(this.windows.labels.truncated, this.windows.datasets.truncated);
  }

  isRebind(name: InputName, value: unknown): boolean {
    return !this.streamBuffer && this.#bindings.matches(name, value, name === 'labels' ? this._labels : this._datasets);
  }

  /** Materialization changes the storage, never the mode that admitted the stream.
   *  Either input can be replaced while the other still needs a shorter window. */
  materializeStreamBuffer(keepLabels: boolean, keepDatasets: boolean): void {
    const buffer = this.streamBuffer;
    if (!buffer) return;
    this.streamBuffer = undefined;
    if (keepLabels) {
      this._labels = buffer.materializeLabels();
      this.#bindings.record('labels', this._labels);
      this.#record('labels', this.windows.labels.mode);
    }
    if (keepDatasets) {
      this._datasets = buffer.materializeDatasets();
      this.#bindings.record('datasets', this._datasets);
      this.#record('datasets', this.windows.datasets.mode);
    }
  }

  /** A successful append owns both inputs, whether they live in a ring or in frozen arrays. */
  #recordAppend(mode: HistoryMode, count: number, seriesCount: number, truncated = false): void {
    this.#labelsExtent = count;
    this.#seriesExtent = { count: seriesCount, domain: count };
    this.#record('labels', mode);
    this.#record('datasets', mode, 0, truncated ? mode.retain : undefined);
  }

  #mode(): HistoryMode {
    const long = this.host.zoomable || this.host.withOverview;
    const retain = this.host.followLatest || this.host.timeAxis ? 'newest' : 'oldest';
    return { long, retain };
  }

  #seriesValueBound(mode: HistoryMode): number {
    return chartSeriesValueLimit(this.#seriesExtent.count, 1, mode.long);
  }

  /** Leading categories that labels and every series drop together to keep the newest entries. */
  #newestOffset(mode: HistoryMode): number {
    if (mode.retain !== 'newest') return 0;
    return Math.max(0, Math.max(this.#labelsExtent, this.#seriesExtent.domain) - this.#seriesValueBound(mode));
  }

  #snapshotOptions(name: InputName, mode: HistoryMode): PublicCollectionSnapshotOptions {
    return {
      retain: mode.retain,
      onReject: report => warnRejectedEntries(this.host, name, report),
      ...(mode.long ? { ceilings: LONG_CHART_SNAPSHOT_CEILINGS } : {}),
    };
  }

  admitLabels(value: unknown): void {
    this.#admit('labels', value);
  }

  admitDatasets(value: unknown): void {
    this.#admit('datasets', value);
  }

  #admit(name: InputName, value: unknown): void {
    // Capture the mode before reading any caller-owned descriptors.
    const mode = this.#mode();
    if (name === 'labels') this.#labelsExtent = safeIsArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
    else this.#seriesExtent = chartSeriesExtent(value);
    const offset = this.#newestOffset(mode);
    const source = typeof value === 'object' && value !== null && typeof WeakRef === 'function' ? new WeakRef(value) : undefined;
    this.#copy(name, mode, offset, value, source);
    this.#bindings.record(name, value);
    // Reading a descriptor can replace the other input and move the shared window.
    const shared = this.#newestOffset(mode);
    if (shared !== offset) this.#reconcile(name, mode);
    const sibling = name === 'labels' ? 'datasets' : 'labels';
    if (this.windows[sibling].offset !== shared) this.#reconcile(sibling, mode);
  }

  #copy(name: InputName, mode: HistoryMode, offset: number, value: unknown, source?: WeakRef<object>): void {
    const truncated = name === 'labels'
      ? this.#copyLabels(value, mode, offset)
      : this.#copyDatasets(value, mode, offset);
    this.#record(name, mode, offset, truncated ? mode.retain : undefined, source);
  }

  #copyLabels(value: unknown, mode: HistoryMode, sharedOffset: number): boolean {
    const list = safeIsArray(value) ? value : undefined;
    const length = list ? this.#labelsExtent : 0;
    const offset = Math.min(sharedOffset, length);
    const source = list && offset > 0
      ? Array.from({ length: length - offset }, (_, entry) => readOwnDataValue(list, String(entry + offset)))
      : value;
    let truncated = offset > 0;
    const options = this.#snapshotOptions('labels', mode);
    const snapshot = snapshotPublicCollection(source, this.host.ownerDocument?.defaultView, {
      ...options,
      onReject: truncated ? undefined : options.onReject,
      onTruncate: () => { truncated = true; },
    });
    if (truncated && DEV_DIAGNOSTICS) {
      devWarnOnce(collectionTruncationWarningKey(this.host.localName, 'labels'),
        `<${this.host.localName}>: 'labels' exceeded its entry bound and kept only its ${mode.retain} entries.`);
    }
    this._labels = safeIsArray(snapshot) ? snapshot as readonly string[] : Object.freeze([]);
    return truncated;
  }

  #copyDatasets(value: unknown, mode: HistoryMode, offset: number): boolean {
    this.model.polarScale = undefined;
    if (hasAnyTypedArraySeries(value)) return this.#admitTypedDatasets(value as readonly unknown[], mode, offset);
    this.hasTypedArrayData = false;
    const bounded = boundChartSeriesValues(value, 1, { ...mode, offset });
    let truncated = bounded !== undefined;
    const options = this.#snapshotOptions('datasets', mode);
    const snapped = snapshotPublicCollection(bounded ?? value, this.host.ownerDocument?.defaultView, {
      ...options,
      onReject: bounded ? undefined : options.onReject,
      onResult: result => { truncated ||= result.truncated; },
    });
    this._datasets = normalizeLiteChartSeriesRows(snapped);
    return truncated;
  }

  #admitTypedDatasets(value: readonly unknown[], mode: HistoryMode, offset: number): boolean {
    const rawCount = readOwnArrayLength(value) ?? 0;
    const count = Math.min(rawCount, PUBLIC_COLLECTION_ENTRY_LIMIT);
    const limit = chartSeriesValueLimit(count, 1, mode.long);
    const newest = mode.retain === 'newest';
    const common = newest ? Math.max(0, Math.floor(offset)) : 0;
    let rejected = 0;
    // Each series is read on its own; the warning counts them together.
    const options = { ...this.#snapshotOptions('datasets', mode), onReject: () => { rejected += 1; } };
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
    this._datasets = Object.freeze(rows);
    return truncated;
  }

  /** Appends one category either via the O(1) columnar ring buffer or owned snapshot fallback. */
  appendCategory(
    label: string,
    values: (number | null)[],
    maxPoints: number,
    onSnapshotAppend?: () => void,
  ): { readonly usedStream: boolean; readonly priorCount: number; readonly retained: number; readonly dropped: number } {
    const mode = this.#mode();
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
      mode.long,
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
      this.streamBuffer = buffer;
      this.hasTypedArrayData = buffer.hasTypedArrayData;
      this.#recordAppend(mode, count, buffer.seriesCount);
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
    this._labels = Object.freeze(labels);
    this.#bindings.record('labels', this._labels);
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
    // Rolling the data already respects the new bound. Metadata carried over from
    // a longer history, such as scatter points, still needs the smaller snapshot.
    const shortened = this.windows.datasets.mode.long && !mode.long && this.#copyDatasets(this._datasets, mode, 0);
    this.#bindings.record('datasets', this._datasets);
    this.#recordAppend(mode, retained, this._datasets.length, shortened);
    this.host.requestUpdate('datasets', previous);
    if (start > 0) this.shiftIndexes(start);
    return { usedStream: false, priorCount, retained, dropped: start };
  }

  /** Move a partial snapshot whose original input is no longer available. A missing
   *  prefix stays blank. Padding and trimming share the same per-series bound. */
  #shift(name: InputName, mode: HistoryMode, offset: number): void {
    const prior = this.windows[name];
    const delta = offset - prior.offset;
    const limit = name === 'datasets' ? this.#seriesValueBound(mode)
      : mode.long ? LONG_CHART_SNAPSHOT_CEILINGS.entries : PUBLIC_COLLECTION_ENTRY_LIMIT;
    const pad = Math.min(limit, Math.max(0, -delta));
    const start = Math.max(0, delta);
    const end = start + limit - pad;
    let truncated = prior.truncated;
    const account = (length: number) => {
      if (start && length) truncated = combinedTruncation(truncated, 'newest');
      if (length > end) truncated = combinedTruncation(truncated, 'oldest');
    };
    const shift = <T>(values: readonly T[], blank: T): readonly T[] =>
      values.length ? Object.freeze([...Array.from({ length: pad }, () => blank), ...values.slice(start, end)]) : values;
    if (name === 'labels') {
      account(this._labels.length);
      this._labels = shift(this._labels, '');
    } else {
      this._datasets = Object.freeze(this._datasets.map(series => {
        account(series.data.length);
        const colors = Array.isArray(series.colors) ? series.colors : undefined;
        if (colors) account(colors.length);
        return Object.freeze({
          ...series,
          ...(colors ? { colors: shift(colors, '') } : {}),
          data: isNumericTypedArray(series.data) ? shiftTypedArray(series.data, delta, limit) : shift(series.data, null),
        });
      }));
      // A smaller snapshot ceiling also applies to non-category arrays such as scatter points.
      if (prior.mode.long && !mode.long && this.#copyDatasets(this._datasets, mode, 0)) {
        truncated = combinedTruncation(truncated, mode.retain);
      }
    }
    this.#record(name, mode, offset, truncated);
  }

  #reconcile(name: InputName, mode: HistoryMode): void {
    const prior = this.windows[name];
    const offset = this.#newestOffset(mode);
    const source = prior.source?.deref();
    if (offset === prior.offset) {
      if (prior.mode.long === mode.long && prior.mode.retain === mode.retain) return;
      const shrinking = prior.mode.long && !mode.long &&
        (name === 'datasets' || this._labels.length > PUBLIC_COLLECTION_ENTRY_LIMIT);
      if (!shrinking && !(prior.truncated && source)) {
        this.#record(name, mode, offset, prior.truncated, prior.source);
        return;
      }
    }

    const previous = name === 'labels' ? this._labels : this._datasets;
    if (source || (!prior.truncated && prior.offset === 0)) {
      // A complete snapshot can itself be narrowed. It must not become a substitute
      // source for recovering entries dropped by this or a future mode change.
      this.#copy(name, mode, offset, source ?? previous, prior.source);
    } else {
      this.#shift(name, mode, offset);
    }
    // Without a live source, the new snapshot owns the binding. A caller can
    // still restore an earlier, longer snapshot by assigning it again.
    if (!source) this.#bindings.record(name, name === 'labels' ? this._labels : this._datasets);
    this.host.requestUpdate(name, previous);
  }

  /** Reconcile both inputs independently after a change of history length or retained end. */
  readmit(): void {
    const mode = this.#mode();
    if (this.streamBuffer) {
      const prior = this.windows.labels.mode;
      if (prior.long === mode.long && prior.retain === mode.retain) return;
      this.materializeStreamBuffer(true, true);
    }
    this.#reconcile('labels', mode);
    this.#reconcile('datasets', mode);
    // A held source can change a property inside willUpdate, where Lit coalesces
    // it into the current update. Reconcile once more, without an unbounded retry.
    const final = this.#mode();
    const shared = this.#newestOffset(final);
    if (final.long !== mode.long || final.retain !== mode.retain ||
        this.windows.labels.offset !== shared || this.windows.datasets.offset !== shared) {
      this.#reconcile('labels', final);
      this.#reconcile('datasets', final);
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
