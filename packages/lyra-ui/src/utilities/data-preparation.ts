import type { LyraSourceRevision } from '../data-sources.js';
import { sourceCount, sourceRevision } from '../internal/source-request-controller.js';

export type LyraSourceValue<T> = T | PromiseLike<T>;
export interface LyraSourceRequest { readonly signal: AbortSignal; }
/**
 * Immutable, replayable source positions. Count is a safe nonnegative integer. Each read returns
 * an array of exactly the requested size (at most 8,192); holes remain invalid positions, and
 * non-array/short/long responses reject. Revision and payload must stay unchanged while reading.
 * Source-owned storage is never copied wholesale. Observed count/revision changes reject.
 */
export interface LyraIndexedInput<T> {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  read(start: number, count: number, request: LyraSourceRequest): LyraSourceValue<readonly T[]>;
}
/**
 * Preparation inspects all positions in chunks, default 2,048, clamped to 1–8,192. Chunk sizes
 * must be positive safe integers. Tasks yield between chunks and abort before/after each await
 * and before publication. Reader/selector exceptions reject; results are deeply immutable.
 */
export interface LyraPreparationOptions {
  readonly signal?: AbortSignal | undefined;
  readonly batchSize?: number | undefined;
}
export interface LyraObservationCounts {
  readonly sourceCount: number;
  readonly validCount: number;
  readonly invalidCount: number;
}
export interface LyraNumericDomain { readonly min: number; readonly max: number; }
export interface LyraSeriesObservation { readonly x: number; readonly y: number | null; }
export interface LyraSeriesSample extends LyraSeriesObservation {
  readonly sourceIndex: number;
  readonly breakBefore: boolean;
}
export interface LyraPreparedSeries {
  readonly id: string;
  readonly label: string;
  readonly counts: LyraObservationCounts;
  readonly xDomain: LyraNumericDomain | null;
  readonly yDomain: LyraNumericDomain | null;
  readonly samples: readonly LyraSeriesSample[];
}
export interface LyraSeriesRangeRequest extends LyraSourceRequest {
  readonly seriesId: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly maxPoints: number;
}
export interface LyraSeriesPointRef { readonly seriesId: string; readonly sourceIndex: number; }
export interface LyraPreparedSeriesData {
  readonly kind: 'series';
  readonly revision: LyraSourceRevision;
  readonly series: readonly LyraPreparedSeries[];
  getPoint(ref: LyraSeriesPointRef, request: LyraSourceRequest): LyraSourceValue<LyraSeriesObservation | null>;
  queryRange?(request: LyraSeriesRangeRequest): LyraSourceValue<readonly LyraSeriesSample[]>;
}
export interface LyraPreparedCategoryData {
  readonly kind: 'categories';
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly categories: readonly { readonly id: string; readonly label: string }[];
  readonly categoryCounts: readonly number[];
  readonly series: readonly { readonly id: string; readonly label: string; readonly values: readonly number[] }[];
  readonly aggregation: 'count' | 'sum' | 'mean' | 'host-defined';
}
export interface LyraHistogramDistribution {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly domain: LyraNumericDomain | null;
  readonly edges: readonly number[];
  readonly binCounts: readonly number[];
  readonly belowCount: number;
  readonly aboveCount: number;
}
export interface LyraWeightedWord { readonly id: string; readonly text: string; readonly weight: number; }
export interface LyraPreparedWordCloud {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly totalWeight: number;
  readonly retainedWeight: number;
  readonly words: readonly LyraWeightedWord[];
}
export interface LyraPreparedWaveform {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly sampleCount: number;
  readonly duration: number;
  readonly buckets: readonly { readonly startIndex: number; readonly endIndex: number; readonly maxAmplitude: number }[];
  readonly firstAmplitude: number | null;
  readonly lastAmplitude: number | null;
}

interface Snapshot<T> {
  readonly input: LyraIndexedInput<T>;
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly read: LyraIndexedInput<T>['read'];
}
interface Preparation {
  readonly signal: AbortSignal;
  readonly batchSize: number;
}

function budget(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) throw new RangeError('Invalid preparation budget');
  return Math.min(value, maximum);
}
function preparation(options: LyraPreparationOptions = {}): Preparation {
  const signal = options.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  return { signal, batchSize: budget(options.batchSize, 2048, 1, 8192) };
}
function snapshot<T>(input: LyraIndexedInput<T>): Snapshot<T> {
  if (!input || typeof input !== 'object') throw new TypeError('Invalid source input');
  const revision = sourceRevision(input.revision);
  const count = sourceCount(input.count);
  const read = input.read;
  if (typeof read !== 'function') throw new TypeError('Invalid source reader');
  return { input, revision, count, read };
}
function current<T>(source: Snapshot<T>, signal: AbortSignal): void {
  signal.throwIfAborted();
  if (source.input.revision !== source.revision || source.input.count !== source.count) throw new Error('Source snapshot revision or count changed');
}
function abortable<T>(value: LyraSourceValue<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const aborted = () => { signal.removeEventListener('abort', aborted); reject(signal.reason); };
    signal.addEventListener('abort', aborted, { once: true });
    Promise.resolve(value).then(result => {
      signal.removeEventListener('abort', aborted);
      // An abort rejects from its listener first, which makes this a no-op.
      resolve(result);
    }, error => {
      signal.removeEventListener('abort', aborted);
      reject(error);
    });
    if (signal.aborted) aborted();
  });
}
const SLICE_BUDGET_MS = 10;

interface SchedulerLike {
  readonly yield?: () => Promise<void>;
}

/** Node keeps the process alive for a referenced port; browsers have neither method. */
interface NodePort extends MessagePort {
  ref?: () => void;
  unref?: () => void;
}

let sharedYieldChannel: MessageChannel | undefined;
const yieldWaiters: Array<(() => void) | null> = [];
let yieldWaiterHead = 0;

function now(): number {
  return performance.now();
}

function getYieldChannel(): MessageChannel | undefined {
  if (typeof MessageChannel !== 'function') return undefined;
  if (sharedYieldChannel) return sharedYieldChannel;
  const channel = new MessageChannel();
  const receiver: NodePort = channel.port1;
  receiver.onmessage = () => {
    const callback = yieldWaiters[yieldWaiterHead];
    yieldWaiters[yieldWaiterHead] = null;
    yieldWaiterHead += 1;
    if (yieldWaiterHead === yieldWaiters.length) {
      yieldWaiters.length = 0;
      yieldWaiterHead = 0;
      receiver.unref?.();
    }
    callback?.();
  };
  sharedYieldChannel = channel;
  return channel;
}

// Callers check the signal immediately before yielding, and an abort rejects from its listener before
// any later continuation could resolve.
function yieldChunk(signal: AbortSignal): Promise<void> {
  const scheduler = (globalThis as { readonly scheduler?: SchedulerLike }).scheduler;
  if (scheduler && typeof scheduler.yield === 'function') {
    return new Promise<void>((resolve, reject) => {
      const onAbort = (): void => reject(signal.reason);
      const settle = (): void => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      void scheduler.yield!().then(settle, settle);
    });
  }
  const channel = getYieldChannel();
  if (channel) {
    return new Promise<void>((resolve, reject) => {
      const slot = yieldWaiters.length;
      const onAbort = (): void => {
        yieldWaiters[slot] = null;
        reject(signal.reason);
      };
      yieldWaiters.push(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      });
      signal.addEventListener('abort', onAbort, { once: true });
      (channel.port1 as NodePort).ref?.();
      channel.port2.postMessage(undefined);
    });
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, 0);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
async function read<T>(source: Snapshot<T>, start: number, count: number, signal: AbortSignal): Promise<readonly T[]> {
  current(source, signal);
  const raw = source.read.call(source.input, start, count, { signal });
  if (Array.isArray(raw)) {
    current(source, signal);
    if (raw.length !== count) throw new TypeError('Invalid source range response');
    return raw;
  }
  const values = await abortable(raw, signal);
  current(source, signal);
  if (!Array.isArray(values) || values.length !== count) throw new TypeError('Invalid source range response');
  return values;
}
async function scanRanges<T>(
  source: Snapshot<T>, state: Preparation,
  visit: (values: readonly T[], start: number, size: number) => void,
): Promise<void> {
  current(source, state.signal);
  let sliceStart = now();
  for (let start = 0; start < source.count;) {
    const size = Math.min(state.batchSize, source.count - start);
    // Keep only this bounded source range, including holes as invalid positions.
    const values = await read(source, start, size, state.signal);
    visit(values, start, size);
    start += size;
    current(source, state.signal);
    if (start < source.count && now() - sliceStart >= SLICE_BUDGET_MS) {
      await yieldChunk(state.signal);
      sliceStart = now();
      current(source, state.signal);
    }
  }
  current(source, state.signal);
}
function scan<T>(source: Snapshot<T>, state: Preparation, visit: (value: T, index: number, present: boolean) => void): Promise<void> {
  return scanRanges(source, state, (values, start, size) => {
    const plainProto = Object.getPrototypeOf(values) === Array.prototype;
    if (plainProto) {
      for (let offset = 0; offset < size; offset++) {
        if ((offset & 4095) === 0) state.signal.throwIfAborted();
        const value = values[offset];
        if (value !== undefined) visit(value, start + offset, true);
        else visit(undefined as T, start + offset, Object.hasOwn(values, offset));
      }
    } else {
      for (let offset = 0; offset < size; offset++) {
        if ((offset & 4095) === 0) state.signal.throwIfAborted();
        const present = Object.hasOwn(values, offset);
        visit(present ? values[offset]! : undefined as T, start + offset, present);
      }
    }
  });
}
function finite(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function sum(a: number, b: number): number {
  const value = a + b;
  if (!Number.isFinite(value)) throw new RangeError('Numeric accumulation overflow');
  return value;
}
function counts(sourceCount: number, validCount: number): LyraObservationCounts {
  return Object.freeze({ sourceCount, validCount, invalidCount: sourceCount - validCount });
}
function domain(min: number, max: number): LyraNumericDomain | null {
  return min === Infinity ? null : Object.freeze({ min, max });
}
function metadata(id: string, label: string): { readonly id: string; readonly label: string } {
  if (typeof id !== 'string' || id.length > 256 || !id.trim()) throw new TypeError('Invalid metadata ID');
  if (typeof label !== 'string' || label.length > 1024) throw new TypeError('Invalid metadata label');
  return Object.freeze({ id, label });
}
function metadataBudget(entries: readonly { readonly id: string; readonly label: string }[]): void {
  let units = 0;
  for (const entry of entries) units += entry.id.length + entry.label.length;
  if (units > 65536) throw new RangeError('Metadata label budget exceeded');
}
function boundary(count: number, partitions: number, index: number): number {
  return Math.floor(count / partitions) * index + Math.min(index, count % partitions);
}
function observation(value: LyraSeriesObservation): { readonly x: number; readonly y: number } | null {
  if (!value || typeof value !== 'object') return null;
  const x = value.x;
  const y = value.y;
  return finite(x) && finite(y) ? { x, y } : null;
}
interface Candidate { readonly x: number; readonly y: number; readonly sourceIndex: number; readonly gaps: number; }

/**
 * Counts the rendered entry footprint of prepared series data: one entry per sample plus one
 * separator entry for every interior `breakBefore` gap. A line `lr-lite-chart` shows the data when
 * this count plus two reserved entries fits `max-records`; bars need no separator entries.
 */
export function countPreparedSeriesEntries(data: Pick<LyraPreparedSeriesData, 'series'>): number {
  let total = 0;
  for (const s of data.series) {
    for (let i = 0; i < s.samples.length; i++) {
      total += i > 0 && s.samples[i]!.breakBefore ? 2 : 1;
    }
  }
  return total;
}

function seriesEntryCount(samples: readonly LyraSeriesSample[]): number {
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    total += i > 0 && samples[i]!.breakBefore ? 2 : 1;
  }
  return total;
}

/** Drops every second sample. The endpoints always stay. The lowest and highest sample go last, and only with
 *  `dropExtremes`; without it the result can stay above the target. */
function thinSamplesForBudget(samples: readonly LyraSeriesSample[], targetEntries: number, dropExtremes: boolean): readonly LyraSeriesSample[] {
  let current = samples;
  let low = samples[0], high = samples[0];
  for (const sample of samples) {
    if (sample.y === null) continue;
    if (low!.y === null || sample.y < low!.y) low = sample;
    if (high!.y === null || sample.y > high!.y) high = sample;
  }
  let extremes = new Set<number | undefined>([low?.sourceIndex, high?.sourceIndex]);
  // The one ordinary sample to drop when every second sample is a protected one.
  let spare = -1;
  while (current.length > 2 && seriesEntryCount(current) > targetEntries) {
    const next: LyraSeriesSample[] = [];
    let pendingBreak = false;
    for (let i = 0; i < current.length; i++) {
      const sample = current[i]!;
      const keep = spare < 0
        ? i === 0 || i === current.length - 1 || i % 2 === 0 || extremes.has(sample.sourceIndex)
        : i !== spare;
      if (keep) {
        const breakBefore = sample.breakBefore || pendingBreak;
        next.push(breakBefore === sample.breakBefore ? sample : Object.freeze({ ...sample, breakBefore }));
        pendingBreak = false;
      } else if (sample.breakBefore) {
        pendingBreak = true;
      }
    }
    spare = next.length < current.length ? -1
      : next.findIndex((sample, i) => i > 0 && i < next.length - 1 && !extremes.has(sample.sourceIndex));
    if (next.length === current.length && spare < 0) {
      if (!dropExtremes) break;
      extremes = new Set();
    }
    current = next;
  }
  return Object.freeze(current);
}

/**
 * Prepares an extrema-preserving overview, not an exact reconstruction. All observations are
 * inspected in bounded, yielding chunks. Invalid positions remain gaps; x is never renumbered.
 * Budgets default to 500 points per series, require at least 4, and clamp to 1,000. Optional
 * `maxTotalEntries` caps the combined sample + interior gap-separator entry count across all
 * series. Each series keeps its endpoints, so a cap below two samples per series is exceeded, and its
 * lowest and highest sample while the cap has room for them. `lr-lite-chart` reserves two entries for
 * an exact point: pass `maxRecords - 2` and check the result with `countPreparedSeriesEntries()`.
 * Requested aggregate capacity must fit 9,000 samples (45,000 snapshot nodes at five nodes per
 * sample); the chart admits 8,999.
 * IDs are nonblank and at most 256 code units; labels at most 1,024, with 65,536 combined units.
 * Inputs must share one immutable revision. The returned handle intentionally retains their
 * readers/backing storage for exact one-position getPoint reads; it does not implement queryRange.
 */
export function prepareLyraSeriesData(
  series: readonly { readonly id: string; readonly label: string; readonly input: LyraIndexedInput<LyraSeriesObservation> }[],
  options?: LyraPreparationOptions & { readonly maxPointsPerSeries?: number | undefined },
): Promise<LyraPreparedSeriesData>;
export function prepareLyraSeriesData(
  series: readonly { readonly id: string; readonly label: string; readonly input: LyraIndexedInput<LyraSeriesObservation> }[],
  options?: LyraPreparationOptions & {
    readonly maxPointsPerSeries?: number | undefined;
    readonly maxTotalEntries?: number | undefined;
  },
): Promise<LyraPreparedSeriesData>;
export async function prepareLyraSeriesData(
  series: readonly { readonly id: string; readonly label: string; readonly input: LyraIndexedInput<LyraSeriesObservation> }[],
  options: LyraPreparationOptions & {
    readonly maxPointsPerSeries?: number | undefined;
    readonly maxTotalEntries?: number | undefined;
  } = {},
): Promise<LyraPreparedSeriesData> {
  const state = preparation(options);
  if (!Array.isArray(series) || !series.length) throw new RangeError('At least one series is required');
  const totalBudget = options.maxTotalEntries === undefined
    ? undefined
    : budget(options.maxTotalEntries, 9000, Math.max(1, series.length), 18000);
  const requestedCapacity = budget(options.maxPointsPerSeries, 500, 4, 1000);
  const capacity = totalBudget === undefined
    ? requestedCapacity
    : Math.min(requestedCapacity, Math.max(4, Math.floor(totalBudget / series.length)));
  if (series.length > Math.floor(9000 / capacity)) throw new RangeError('Series snapshot capacity budget exceeded');
  const sources = new Map<string, Snapshot<LyraSeriesObservation>>();
  const entries: { readonly id: string; readonly label: string }[] = [];
  for (let index = 0; index < series.length; index++) {
    if (!Object.hasOwn(series, index)) throw new TypeError('Invalid series entry');
    const entry = series[index];
    if (!entry || typeof entry !== 'object') throw new TypeError('Invalid series entry');
    const meta = metadata(entry.id, entry.label);
    if (sources.has(meta.id)) throw new TypeError('Duplicate series ID');
    sources.set(meta.id, snapshot(entry.input));
    entries.push(meta);
  }
  metadataBudget(entries);
  const revision = sources.get(entries[0]!.id)!.revision;
  for (const source of sources.values()) if (source.revision !== revision) throw new Error('Series revision mismatch');
  const prepared: LyraPreparedSeries[] = [];
  for (const entry of entries) {
    const source = sources.get(entry.id)!;
    let valid = 0, gaps = 0, xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    let lastX = 0, lastY = 0, lastIndex = -1, lastGaps = 0;
    let first: Candidate | undefined, low: Candidate | undefined, high: Candidate | undefined;
    const candidates: Candidate[] = [];
    const exact = source.count <= capacity;
    const partitions = Math.floor((capacity - 2) / 2);
    let partition = 0, nextBoundary = exact ? Infinity : boundary(source.count, partitions, 1);
    const flush = () => {
      if (low) candidates.push(low);
      if (high && high !== low) candidates.push(high);
      low = high = undefined;
    };
    // Process a whole range per call so the extrema stay local to the observation loop.
    await scanRanges(source, state, (values, start, size) => {
      const plain = Object.getPrototypeOf(values) === Array.prototype;
      for (let offset = 0; offset < size; offset++) {
        if ((offset & 4095) === 0) state.signal.throwIfAborted();
        const value = (plain || Object.hasOwn(values, offset)) ? values[offset] : undefined;
        const sourceIndex = start + offset;
        if (sourceIndex >= nextBoundary) {
          flush();
          partition++;
          nextBoundary = boundary(source.count, partitions, partition + 1);
        }
        if (!value || typeof value !== 'object') { gaps++; continue; }
        const x = value.x, y = value.y;
        if (!finite(x) || !finite(y)) { gaps++; continue; }
        valid++;
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
        // Most of a long source never becomes a sample, so only a new extreme is worth an object.
        const isLow = !low || y < low.y, isHigh = !high || y > high.y;
        if (exact || !first || isLow || isHigh) {
          const candidate = { x, y, sourceIndex, gaps };
          first ??= candidate;
          if (exact) candidates.push(candidate);
          else {
            if (isLow) low = candidate;
            if (isHigh) high = candidate;
          }
        }
        lastX = x; lastY = y; lastIndex = sourceIndex; lastGaps = gaps;
      }
    });
    if (!exact) {
      flush();
      if (first) candidates.push(first);
      if (lastIndex > (first?.sourceIndex ?? -1)) candidates.push({ x: lastX, y: lastY, sourceIndex: lastIndex, gaps: lastGaps });
    }
    candidates.sort((a, b) => a.sourceIndex - b.sourceIndex);
    const samples: LyraSeriesSample[] = [];
    let previous: Candidate | undefined;
    for (const point of candidates) {
      if (point.sourceIndex === previous?.sourceIndex) continue;
      samples.push(Object.freeze({ x: point.x, y: point.y, sourceIndex: point.sourceIndex, breakBefore: !previous || point.gaps !== previous.gaps }));
      previous = point;
    }
    prepared.push(Object.freeze({ ...entry, counts: counts(source.count, valid), xDomain: domain(xMin, xMax), yDomain: domain(yMin, yMax), samples: Object.freeze(samples) }));
  }
  if (totalBudget !== undefined) {
    let totalEntries = countPreparedSeriesEntries({ series: prepared });
    // A series gives up its lowest or highest sample only once no series has another one to drop.
    const onlyExtremesLeft = new Set<number>();
    let dropExtremes = false;
    while (totalEntries > totalBudget) {
      let widestIndex = -1;
      let widestEntries = 0;
      for (let i = 0; i < prepared.length; i++) {
        const s = prepared[i]!;
        if (s.samples.length <= 2 || (!dropExtremes && onlyExtremesLeft.has(i))) continue;
        const count = seriesEntryCount(s.samples);
        if (count > widestEntries) {
          widestEntries = count;
          widestIndex = i;
        }
      }
      if (widestIndex < 0) {
        if (dropExtremes) break;
        dropExtremes = true;
        continue;
      }
      const target = prepared[widestIndex]!;
      const excess = totalEntries - totalBudget;
      const targetEntries = Math.max(2, widestEntries - excess);
      const thinned = thinSamplesForBudget(target.samples, targetEntries, dropExtremes);
      const thinnedEntries = seriesEntryCount(thinned);
      if (thinnedEntries > targetEntries) onlyExtremesLeft.add(widestIndex);
      prepared[widestIndex] = Object.freeze({ ...target, samples: thinned });
      totalEntries += thinnedEntries - widestEntries;
    }
  }
  for (const source of sources.values()) current(source, state.signal);
  return Object.freeze({
    kind: 'series' as const, revision, series: Object.freeze(prepared),
    async getPoint(ref: LyraSeriesPointRef, request: LyraSourceRequest): Promise<LyraSeriesObservation | null> {
      const source = sources.get(ref.seriesId);
      if (!source) throw new RangeError('Unknown series ID');
      if (!Number.isSafeInteger(ref.sourceIndex) || ref.sourceIndex < 0 || ref.sourceIndex >= source.count) throw new RangeError('Source index out of range');
      const values = await read(source, ref.sourceIndex, 1, request.signal);
      const point = Object.hasOwn(values, 0) ? observation(values[0]!) : null;
      current(source, request.signal);
      return point ? Object.freeze(point) : null;
    },
  });
}

/**
 * Reduces every source position into at most 1,000 declared categories and one result series.
 * Unknown/null categories and nonfinite sum/mean values are invalid, unless an unknown ID maps
 * to the declared Other category. Empty categories have value zero. Means use sums/counts;
 * overflowing finite sums reject. IDs/labels use the same bounds as series preparation.
 * Sum/mean require an own numeric valueOf callback; count ignores valueOf entirely.
 * Selectors must be synchronous scalar functions; their arbitrary computation cost is caller-owned.
 */
export async function prepareLyraCategoryData<T>(
  input: LyraIndexedInput<T>,
  options: LyraPreparationOptions & {
    readonly categories: readonly { readonly id: string; readonly label: string }[];
    readonly seriesId: string;
    readonly seriesLabel: string;
    readonly categoryOf: (value: T, sourceIndex: number) => string | null;
    readonly otherCategoryId?: string | undefined;
  } & (
    | { readonly aggregation: 'count'; readonly valueOf?: ((value: T, sourceIndex: number) => unknown) | undefined }
    | { readonly aggregation: 'sum' | 'mean'; readonly valueOf: (value: T, sourceIndex: number) => number | null }
  ),
): Promise<LyraPreparedCategoryData> {
  const state = preparation(options), source = snapshot(input);
  const aggregation = options.aggregation, categoryOf = options.categoryOf;
  const valueOf = aggregation === 'count' ? undefined : options.valueOf;
  if (!['count', 'sum', 'mean'].includes(aggregation) || typeof categoryOf !== 'function' || (aggregation !== 'count' && (!Object.hasOwn(options, 'valueOf') || typeof valueOf !== 'function' || Object.is(valueOf, Object.prototype.valueOf)))) throw new TypeError('Invalid category reducer');
  if (!Array.isArray(options.categories) || options.categories.length > 1000) throw new RangeError('Category budget exceeded');
  const categories: { readonly id: string; readonly label: string }[] = [];
  for (let index = 0; index < options.categories.length; index++) {
    if (!Object.hasOwn(options.categories, index)) throw new TypeError('Invalid category entry');
    const entry = options.categories[index];
    if (!entry || typeof entry !== 'object') throw new TypeError('Invalid category entry');
    categories.push(metadata(entry.id, entry.label));
  }
  const meta = metadata(options.seriesId, options.seriesLabel);
  metadataBudget([...categories, meta]);
  const positions = new Map<string, number>();
  categories.forEach((entry, index) => {
    if (positions.has(entry.id)) throw new TypeError('Duplicate category ID');
    positions.set(entry.id, index);
  });
  const other = options.otherCategoryId === undefined ? undefined : positions.get(options.otherCategoryId);
  if (options.otherCategoryId !== undefined && other === undefined) throw new TypeError('Unknown Other category ID');
  const totals = new Array<number>(categories.length).fill(0), categoryCounts = new Array<number>(categories.length).fill(0);
  let valid = 0;
  await scan(source, state, (value, index, present) => {
    if (!present) return;
    const id = categoryOf(value, index);
    if (typeof id !== 'string' || !id || id.length > 256) return;
    const position = positions.get(id) ?? other;
    if (position === undefined) return;
    const amount = aggregation === 'count' ? 1 : valueOf!(value, index);
    if (!finite(amount)) return;
    totals[position] = sum(totals[position]!, amount);
    categoryCounts[position] = categoryCounts[position]! + 1;
    valid++;
  });
  if (aggregation === 'mean') for (let index = 0; index < totals.length; index++) if (categoryCounts[index]) totals[index] = totals[index]! / categoryCounts[index]!;
  current(source, state.signal);
  return Object.freeze({ kind: 'categories', revision: source.revision, counts: counts(source.count, valid), categories: Object.freeze(categories), categoryCounts: Object.freeze(categoryCounts), series: Object.freeze([Object.freeze({ ...meta, values: Object.freeze(totals) })]), aggregation });
}

function checkedEdges(edges: readonly number[]): number[] {
  if (!Array.isArray(edges) || edges.length < 2 || edges.length > 1001) throw new RangeError('Invalid histogram edge budget');
  const result: number[] = [];
  for (let index = 0; index < edges.length; index++) {
    if (!Object.hasOwn(edges, index)) throw new RangeError('Histogram edges must be finite and strictly increasing');
    const edge = edges[index];
    if (!finite(edge) || (result.length && edge <= result[result.length - 1]!)) throw new RangeError('Histogram edges must be finite and strictly increasing');
    result.push(edge);
  }
  return result;
}
function automaticEdges(min: number, max: number, bins: number): number[] {
  if (min === Infinity) return [];
  let low = min, high = max;
  if (low === high) {
    const padding = Math.max(0.5, Math.abs(low) * 0.01);
    if (Number.isFinite(low - padding)) low -= padding;
    if (Number.isFinite(high + padding)) high += padding;
  }
  const edges = [low];
  const width = high - low;
  for (let index = 1; index < bins; index++) {
    const fraction = index / bins;
    edges.push(Number.isFinite(width) ? low + width * fraction : low * (1 - fraction) + high * fraction);
  }
  edges.push(high);
  return checkedEdges(edges);
}

/**
 * Builds an exact full-source distribution: half-open bins, with an inclusive last upper edge.
 * Explicit finite increasing edges use one pass; automatic bins use two replayable passes of
 * one immutable revision. Bin counts clamp to 1,000. Unrepresentable distinct edges reject.
 * Constant domains get a finite nonzero display interval; the observed domain stays unchanged.
 */
export async function prepareLyraHistogram(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & ({ readonly edges: readonly number[] } | { readonly binCount: number }),
): Promise<LyraHistogramDistribution> {
  const state = preparation(options), source = snapshot(input);
  let min = Infinity, max = -Infinity, valid = 0;
  const explicit = Object.hasOwn(options, 'edges') && (options as { readonly edges?: readonly number[] | undefined }).edges !== undefined;
  let edges: number[];
  if (explicit) edges = checkedEdges((options as { readonly edges: readonly number[] }).edges);
  else {
    const bins = budget((options as { readonly binCount?: number | undefined }).binCount, 10, 1, 1000);
    await scan(source, state, value => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        if (value < min) min = value;
        if (value > max) max = value;
      }
    });
    edges = automaticEdges(min, max, bins);
  }
  const edgeCount = edges.length;
  const binCounts = new Array<number>(Math.max(0, edgeCount - 1)).fill(0);
  const firstEdge = edges[0]!;
  const lastEdge = edges[edgeCount - 1]!;
  const lastBin = binCounts.length - 1;
  let belowCount = 0, aboveCount = 0;
  await scan(source, state, value => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    valid++;
    if (explicit) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    if (!edgeCount) throw new Error('Source snapshot values changed between passes');
    if (value < firstEdge) { belowCount++; return; }
    if (value > lastEdge) { aboveCount++; return; }
    let low = 0, high = edgeCount - 1;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (value < edges[middle]!) high = middle;
      else low = middle;
    }
    const position = low < lastBin ? low : lastBin;
    binCounts[position] = binCounts[position]! + 1;
  });
  current(source, state.signal);
  return Object.freeze({ revision: source.revision, counts: counts(source.count, valid), domain: domain(min, max), edges: Object.freeze(edges), binCounts: Object.freeze(binCounts), belowCount, aboveCount });
}

interface WordCandidate { readonly word: LyraWeightedWord; readonly index: number; }
function worse(a: WordCandidate, b: WordCandidate): boolean { return a.word.weight < b.word.weight || (a.word.weight === b.word.weight && a.index > b.index); }

/**
 * Selects exact global top-K (default/max 150) from an already aggregated unique-ID word catalog.
 * Stable ties favor earlier positions. Global ID uniqueness is the caller's contract; only
 * duplicates among retained candidates can be detected with bounded memory. Blank or >256-unit
 * text, invalid IDs (>256 units/blank), and negative/nonfinite weights are invalid observations.
 * Valid total weight includes omitted words. If chosen labels exceed 16,384 code units the call
 * rejects; lower maxWords rather than silently clipping labels or dropping selected words.
 */
export async function prepareLyraWordCloud(
  input: LyraIndexedInput<LyraWeightedWord>,
  options: LyraPreparationOptions & { readonly maxWords?: number | undefined } = {},
): Promise<LyraPreparedWordCloud> {
  const state = preparation(options), source = snapshot(input);
  const capacity = budget(options.maxWords, 150, 1, 150);
  const heap: WordCandidate[] = [], ids = new Set<string>();
  let valid = 0, totalWeight = 0;
  await scan(source, state, (value, index) => {
    if (!value || typeof value !== 'object') return;
    const { id, text, weight } = value;
    if (typeof id !== 'string' || id.length > 256 || !id.trim() || typeof text !== 'string' || text.length > 256 || !text.trim() || !finite(weight) || weight < 0) return;
    valid++;
    totalWeight = sum(totalWeight, weight);
    if (ids.has(id)) throw new TypeError('Duplicate retained word ID');
    const candidate = { word: Object.freeze({ id, text, weight }), index };
    if (heap.length < capacity) {
      ids.add(id);
      heap.push(candidate);
      let position = heap.length - 1;
      while (position > 0) {
        const parent = Math.floor((position - 1) / 2);
        if (!worse(heap[position]!, heap[parent]!)) break;
        [heap[position], heap[parent]] = [heap[parent]!, heap[position]!];
        position = parent;
      }
    } else if (worse(heap[0]!, candidate)) {
      ids.delete(heap[0]!.word.id); ids.add(id);
      heap[0] = candidate;
      let position = 0;
      for (;;) {
        const left = 2 * position + 1, right = left + 1;
        if (left >= heap.length) break;
        const child = right < heap.length && worse(heap[right]!, heap[left]!) ? right : left;
        if (!worse(heap[child]!, heap[position]!)) break;
        [heap[position], heap[child]] = [heap[child]!, heap[position]!];
        position = child;
      }
    }
  });
  heap.sort((a, b) => b.word.weight - a.word.weight || a.index - b.index);
  let retainedWeight = 0, textUnits = 0;
  const words = heap.map(({ word }) => { retainedWeight = sum(retainedWeight, word.weight); textUnits += word.text.length; return word; });
  if (textUnits > 16384) throw new RangeError('Selected word label budget exceeded');
  current(source, state.signal);
  return Object.freeze({ revision: source.revision, counts: counts(source.count, valid), totalWeight, retainedWeight, words: Object.freeze(words) });
}

/**
 * Summarizes the complete duration with positional interval maxima, default/max 65,536 buckets.
 * Finite samples clamp to [0,1]; invalid samples contribute no peak but retain their positions.
 * Endpoint amplitudes refer to the original first/last positions (null when invalid/absent).
 * Source storage remains caller-owned; only bounded chunks and output buckets are retained.
 */
export async function prepareLyraWaveform(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & { readonly duration: number; readonly maxBuckets?: number | undefined },
): Promise<LyraPreparedWaveform> {
  const state = preparation(options), source = snapshot(input);
  const duration = options.duration;
  if (!finite(duration) || duration < 0) throw new RangeError('Invalid waveform duration');
  const size = Math.min(source.count, budget(options.maxBuckets, 65536, 1, 65536));
  const buckets = Array.from({ length: size }, (_, index) => ({ startIndex: boundary(source.count, size, index), endIndex: boundary(source.count, size, index + 1), maxAmplitude: 0 }));
  let position = 0, valid = 0, firstAmplitude: number | null = null, lastAmplitude: number | null = null;
  await scan(source, state, (value, index) => {
    if (index >= buckets[position]!.endIndex) position++;
    const amplitude = finite(value) ? Math.min(1, Math.max(0, value)) : null;
    if (amplitude !== null) { valid++; buckets[position]!.maxAmplitude = Math.max(buckets[position]!.maxAmplitude, amplitude); }
    if (index === 0) firstAmplitude = amplitude;
    if (index === source.count - 1) lastAmplitude = amplitude;
  });
  current(source, state.signal);
  return Object.freeze({ revision: source.revision, counts: counts(source.count, valid), sampleCount: source.count, duration, buckets: Object.freeze(buckets.map(bucket => Object.freeze(bucket))), firstAmplitude, lastAmplitude });
}
