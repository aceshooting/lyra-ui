import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteInterpolate } from '../../../internal/numbers.js';
import type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import { sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import { resolveActiveOrExplicitLocale } from '../../../internal/localization-runtime.js';
import {
  histogramBucketIndex, histogramBucketsInDomain, histogramNumberFormat,
  normalizeHistogramBinCount, type HistogramBucket, type LyraHistogramBinClosure,
} from './histogram-bin.js';

/** One numeric observation and its category for a stacked histogram. */
export interface LyraHistogramSample {
  readonly value: number;
  readonly category: string;
}

interface HistogramBucketSource {
  readonly samples?: readonly LyraHistogramSample[] | null;
  readonly distribution?: LyraHistogramDistribution | null;
  readonly bins: number;
  readonly binEdges?: readonly number[] | null;
  readonly binClosure?: LyraHistogramBinClosure;
  readonly withTailBins?: boolean;
  readonly values: readonly number[];
}

function safeIsArray(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function effectiveClosure(el: HistogramBucketSource): LyraHistogramBinClosure {
  return el.binClosure === 'right' ? 'right' : 'left';
}

function own(value: unknown, key: PropertyKey): unknown {
  if (value === null || typeof value !== 'object') throw new TypeError('Invalid distribution');
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !('value' in descriptor)) throw new TypeError('Invalid distribution');
  return descriptor.value;
}

/** @internal Bounded own-data snapshot; accessors and sparse arrays are not observations. */
export function snapshotHistogramDistribution(value: unknown): LyraHistogramDistribution {
  const revision = sourceRevision(own(value, 'revision'));
  const rawCounts = own(value, 'counts');
  const source = sourceCount(own(rawCounts, 'sourceCount'));
  const valid = sourceCount(own(rawCounts, 'validCount'));
  const invalid = sourceCount(own(rawCounts, 'invalidCount'));
  if (valid > source || invalid !== source - valid) throw new TypeError('Invalid counts');
  const rawEdges = own(value, 'edges'), rawBins = own(value, 'binCounts');
  if (!Array.isArray(rawEdges) || !Array.isArray(rawBins)) throw new TypeError('Invalid bins');
  const edgeLength = sourceCount(own(rawEdges, 'length')), binLength = sourceCount(own(rawBins, 'length'));
  if (edgeLength > 1001 || binLength > 1000 || (edgeLength !== 0 && edgeLength < 2) ||
    binLength !== Math.max(0, edgeLength - 1)) throw new TypeError('Invalid bins');
  const edges: number[] = [], binCounts: number[] = [];
  let hasFiniteEdge = false;
  for (let index = 0; index < edgeLength; index++) {
    const edge = own(rawEdges, index);
    if (typeof edge !== 'number' || Number.isNaN(edge)) throw new TypeError('Invalid edge');
    const allowedInfinite = (index === 0 && edge === -Infinity) || (index === edgeLength - 1 && edge === Infinity);
    if (!Number.isFinite(edge) && !allowedInfinite) throw new TypeError('Invalid edge');
    if (Number.isFinite(edge)) hasFiniteEdge = true;
    if (index > 0 && edge <= edges[index - 1]!) throw new TypeError('Invalid edge');
    edges.push(edge);
  }
  if (edgeLength >= 2 && !hasFiniteEdge) throw new TypeError('Invalid edge');
  let remainder = valid;
  for (let index = 0; index < binLength; index++) {
    const count = sourceCount(own(rawBins, index));
    if (count > remainder) throw new TypeError('Invalid bin count');
    remainder -= count; binCounts.push(count);
  }
  const belowCount = sourceCount(own(value, 'belowCount')), aboveCount = sourceCount(own(value, 'aboveCount'));
  if (belowCount > remainder || aboveCount !== remainder - belowCount || (!edges.length && valid !== 0)) throw new TypeError('Invalid outliers');
  const rawDomain = own(value, 'domain');
  let domain: { readonly min: number; readonly max: number } | null = null;
  if (valid) {
    const min = own(rawDomain, 'min'), max = own(rawDomain, 'max');
    if (typeof min !== 'number' || typeof max !== 'number' || !Number.isFinite(min) || !Number.isFinite(max) || min > max) throw new TypeError('Invalid domain');
    if ((belowCount > 0) !== (min < edges[0]!) || (aboveCount > 0) !== (max > edges.at(-1)!)) throw new TypeError('Invalid outlier domain');
    for (let index = 0; index < binLength; index++) {
      if (binCounts[index] === 0) continue;
      const lo = edges[index]!, hi = edges[index + 1]!;
      if (lo > max || (index === binLength - 1 ? hi < min : hi <= min)) throw new TypeError('Populated bin outside domain');
    }
    const partition = (point: number): number => {
      if (point < edges[0]!) return -1;
      if (point > edges[edgeLength - 1]!) return binLength;
      let index = 0;
      while (index < binLength - 1 && point >= edges[index + 1]!) index++;
      return index;
    };
    const partitionCount = (index: number): number => index < 0 ? belowCount : index === binLength ? aboveCount : binCounts[index]!;
    const minPartition = partition(min), maxPartition = partition(max);
    if (partitionCount(minPartition) === 0 || partitionCount(maxPartition) === 0 ||
      (min !== max && minPartition === maxPartition && partitionCount(minPartition) < 2)) throw new TypeError('Unrepresented domain extrema');
    domain = Object.freeze({ min, max });
  } else if (rawDomain !== null) throw new TypeError('Invalid empty domain');
  return Object.freeze({ revision, counts: Object.freeze({ sourceCount: source, validCount: valid, invalidCount: invalid }),
    domain, edges: Object.freeze(edges), binCounts: Object.freeze(binCounts), belowCount, aboveCount });
}

/** @internal Preserve locale range labels for explicit, potentially unequal-width bins, with optional tail bars. */
export function distributionBuckets(
  distribution: LyraHistogramDistribution, locale?: string, withTailBins = false,
): HistogramBucket[] {
  const { edges, counts, upperInclusive } = resolveDistributionBins(distribution, withTailBins);
  const hasAboveTail = withTailBins && distribution.edges.length >= 2 && distribution.edges[distribution.edges.length - 1] !== Infinity;
  return edgeBuckets(edges, counts, locale, undefined, upperInclusive, hasAboveTail);
}

/** @internal Extended edges, counts, and upper-inclusivity flags for a prepared distribution. */
export function resolveDistributionBins(
  distribution: LyraHistogramDistribution,
  withTailBins: boolean,
): {
  readonly edges: readonly number[];
  readonly counts: readonly number[];
  readonly upperInclusive: readonly boolean[];
} {
  const hasBelow = withTailBins && distribution.edges.length >= 2 && distribution.edges[0] !== -Infinity;
  const hasAbove = withTailBins && distribution.edges.length >= 2 && distribution.edges[distribution.edges.length - 1] !== Infinity;
  if (!hasBelow && !hasAbove) {
    const count = distribution.binCounts.length;
    return {
      edges: distribution.edges,
      counts: distribution.binCounts,
      upperInclusive: distribution.binCounts.map((_, index) =>
        index === count - 1 && distribution.edges[index + 1] !== Infinity),
    };
  }
  const edges = [
    ...(hasBelow ? [-Infinity] : []),
    ...distribution.edges,
    ...(hasAbove ? [Infinity] : []),
  ];
  const counts = [
    ...(hasBelow ? [distribution.belowCount] : []),
    ...distribution.binCounts,
    ...(hasAbove ? [distribution.aboveCount] : []),
  ];
  const interiorCount = distribution.binCounts.length;
  const upperInclusive = [
    ...(hasBelow ? [false] : []),
    ...distribution.binCounts.map((_, index) =>
      index === interiorCount - 1 && distribution.edges[index + 1] !== Infinity),
    ...(hasAbove ? [false] : []),
  ];
  return { edges, counts, upperInclusive };
}

function edgeBuckets(
  edges: readonly number[],
  counts: readonly number[],
  locale?: string,
  fixedFormatter?: Intl.NumberFormat,
  upperInclusive?: readonly boolean[],
  lowerOpenExclusive = false,
): HistogramBucket[] {
  const resolvedLocale = resolveActiveOrExplicitLocale(locale);
  let fallbackWidth = Infinity;
  for (let i = 1; i < edges.length; i++) {
    const span = edges[i]! - edges[i - 1]!;
    if (Number.isFinite(span) && span > 0 && span < fallbackWidth) fallbackWidth = span;
  }
  return Object.freeze(counts.map((count, index) => {
    const lo = edges[index]!, hi = edges[index + 1]!;
    let label: string;
    if (lo === -Infinity) {
      const formatter = fixedFormatter ?? histogramNumberFormat(resolvedLocale, Number.isFinite(fallbackWidth) ? fallbackWidth : Math.abs(hi), Number.isFinite(fallbackWidth) ? undefined : hi);
      label = `${upperInclusive?.[index] ? '≤' : '<'} ${formatter.format(hi)}`;
    } else if (hi === Infinity) {
      const formatter = fixedFormatter ?? histogramNumberFormat(resolvedLocale, Number.isFinite(fallbackWidth) ? fallbackWidth : Math.abs(lo), Number.isFinite(fallbackWidth) ? undefined : lo);
      label = `${lowerOpenExclusive ? '>' : '≥'} ${formatter.format(lo)}`;
    } else {
      const width = hi - lo;
      const formatter = fixedFormatter ?? histogramNumberFormat(resolvedLocale, width);
      const range = (formatter as Intl.NumberFormat & { formatRange?: (start: number, end: number) => string }).formatRange;
      label = range ? range.call(formatter, lo, hi) : `${formatter.format(lo)}–${formatter.format(hi)}`;
    }
    return Object.freeze({ label: `\u2066${label}\u2069`, count });
  })) as HistogramBucket[];
}

const distributionCache = new WeakMap<HistogramBucketSource, {
  source: LyraHistogramDistribution;
  locale: string;
  withTailBins: boolean;
  buckets: HistogramBucket[];
  edges: readonly number[];
  upperInclusive: readonly boolean[];
}>();
const distributionGenerations = new WeakMap<HistogramBucketSource, object>();
/** @internal Rebind an explicitly refreshed mutable distribution. */
export function invalidateHistogramBuckets(el: HistogramBucketSource): void {
  distributionGenerations.set(el, {});
  distributionCache.delete(el);
}

/** Validates explicit bin edges: 2–1,001 strictly increasing boundaries, allowing `-Infinity` as
 *  the first edge and `+Infinity` as the last edge while requiring at least one finite boundary. */
function validExplicitBinEdges(edges: unknown): edges is readonly number[] {
  if (!safeIsArray(edges) || edges.length < 2 || edges.length > 1001) return false;
  let hasFinite = false;
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (typeof edge !== 'number' || Number.isNaN(edge)) return false;
    const allowedInfinite = (i === 0 && edge === -Infinity) || (i === edges.length - 1 && edge === Infinity);
    if (!Number.isFinite(edge) && !allowedInfinite) return false;
    if (Number.isFinite(edge)) hasFinite = true;
    if (i > 0 && edge <= (edges[i - 1] as number)) return false;
  }
  return hasFinite;
}

/** Places a finite observation into explicit bin edges under `'left'` (`[lo, hi)`) or `'right'`
 *  (`(lo, hi]`) closure. Outliers outside finite outer edges return `-1`. */
function explicitHistogramBucketIndex(
  value: number, edges: readonly number[], closure: LyraHistogramBinClosure = 'left',
): number {
  if (!Number.isFinite(value) || value < edges[0]! || value > edges[edges.length - 1]!) return -1;
  let low = 0;
  let high = edges.length - 1;
  if (closure === 'right') {
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (value <= edges[middle]!) high = middle;
      else low = middle;
    }
    return low;
  }
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (value < edges[middle]!) high = middle;
    else low = middle;
  }
  return low;
}

interface ResolvedFixedBuckets {
  readonly buckets: HistogramBucket[];
  readonly resolvedEdges: readonly number[];
  readonly upperInclusive: readonly boolean[];
  readonly hasUnderflowTail: boolean;
  readonly hasOverflowTail: boolean;
}

function fixedBuckets(
  values: readonly number[],
  edges: readonly number[],
  locale: string,
  closure: LyraHistogramBinClosure,
  withTailBins: boolean,
): ResolvedFixedBuckets {
  if (!validExplicitBinEdges(edges)) {
    return { buckets: [], resolvedEdges: [], upperInclusive: [], hasUnderflowTail: false, hasOverflowTail: false };
  }
  const interiorCount = edges.length - 1;
  const counts = Array<number>(interiorCount).fill(0);
  let belowCount = 0;
  let aboveCount = 0;
  const firstEdge = edges[0]!;
  const lastEdge = edges[edges.length - 1]!;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < firstEdge) {
      belowCount++;
    } else if (value > lastEdge) {
      aboveCount++;
    } else {
      const index = explicitHistogramBucketIndex(value, edges, closure);
      if (index >= 0) counts[index]!++;
    }
  }
  const hasUnderflowTail = withTailBins && firstEdge !== -Infinity;
  const hasOverflowTail = withTailBins && lastEdge !== Infinity;
  const resolvedEdges = [
    ...(hasUnderflowTail ? [-Infinity] : []),
    ...edges,
    ...(hasOverflowTail ? [Infinity] : []),
  ];
  const resolvedCounts = [
    ...(hasUnderflowTail ? [belowCount] : []),
    ...counts,
    ...(hasOverflowTail ? [aboveCount] : []),
  ];
  const interiorUpperInclusive = counts.map((_, index) => {
    const hi = edges[index + 1]!;
    if (hi === Infinity) return false;
    return closure === 'right' || index === interiorCount - 1;
  });
  const upperInclusive = [
    ...(hasUnderflowTail ? [false] : []),
    ...interiorUpperInclusive,
    ...(hasOverflowTail ? [false] : []),
  ];
  // Explicit thresholds can have fractional digits even when the interval spans whole decades.
  const formatter = getNumberFormat(resolveActiveOrExplicitLocale(locale), { maximumSignificantDigits: 17 });
  const lowerOpenExclusive = hasOverflowTail || closure === 'right';
  return {
    buckets: edgeBuckets(resolvedEdges, resolvedCounts, locale, formatter, upperInclusive, lowerOpenExclusive),
    resolvedEdges,
    upperInclusive,
    hasUnderflowTail,
    hasOverflowTail,
  };
}

interface RawHistogramCache {
  edges: readonly number[] | null;
  resolvedEdges?: readonly number[];
  upperInclusive?: readonly boolean[];
  hasUnderflowTail: boolean;
  hasOverflowTail: boolean;
  closure: LyraHistogramBinClosure;
  withTailBins: boolean;
  values: readonly number[];
  bins: number;
  locale: string;
  domain: readonly [number, number];
  buckets: HistogramBucket[];
}
const bucketCache = new WeakMap<HistogramBucketSource, RawHistogramCache>();

/** Keep range labels and count only the changed samples while both domain endpoints survive. */
export function extendHistogramBuckets(
  el: HistogramBucketSource, previous: readonly number[], removed: number, added: readonly number[],
): void {
  const cache = bucketCache.get(el);
  if (!cache || cache.edges != null || cache.values !== previous || !cache.buckets.length) return;
  const [lo, hi] = cache.domain;
  for (let index = 0; index < removed; index++) {
    const value = previous[index];
    if (value === lo || value === hi) return;
  }
  if (added.some(value => value < lo || value > hi)) return;
  const deltas = new Int32Array(cache.buckets.length);
  for (let index = 0; index < removed; index++) {
    const value = previous[index]!;
    if (Number.isFinite(value)) deltas[histogramBucketIndex(value, lo, hi, cache.bins, cache.closure)]!--;
  }
  for (const value of added) deltas[histogramBucketIndex(value, lo, hi, cache.bins, cache.closure)]!++;
  const buckets = cache.buckets.map((bucket, i) => deltas[i] ? { label: bucket.label, count: bucket.count + deltas[i]! } : bucket);
  bucketCache.set(el, { ...cache, values: el.values, buckets });
}

const sampledValues = new WeakMap<readonly LyraHistogramSample[], readonly number[]>();

function rawValues(el: HistogramBucketSource): readonly number[] {
  if (!safeIsArray(el.samples)) return safeIsArray(el.values) ? el.values : [];
  let values = sampledValues.get(el.samples);
  if (!values) {
    values = el.samples.filter(sample => typeof sample?.category === 'string').map(sample => sample.value);
    sampledValues.set(el.samples, values);
  }
  return values;
}

/** Numeric interval of the same retained observation bucket used for labels and totals. */
export function histogramBinRange(el: HistogramBucketSource, index: number): readonly [number, number] | undefined {
  const buckets = binnedBuckets(el);
  if (!Number.isInteger(index) || index < 0 || index >= buckets.length) return undefined;
  if (el.distribution != null) {
    const edges = distributionCache.get(el)?.edges;
    return edges ? [edges[index]!, edges[index + 1]!] : undefined;
  }
  const cache = bucketCache.get(el)!;
  if (cache.resolvedEdges?.length) return [cache.resolvedEdges[index]!, cache.resolvedEdges[index + 1]!];
  const [lo, hi] = cache.domain;
  return [finiteInterpolate(lo, hi, index / buckets.length), finiteInterpolate(lo, hi, (index + 1) / buckets.length)];
}

/** Whether bin `index` includes its upper boundary. */
export function histogramBinUpperInclusive(el: HistogramBucketSource, index: number): boolean {
  const buckets = binnedBuckets(el);
  if (!Number.isInteger(index) || index < 0 || index >= buckets.length) return false;
  if (el.distribution != null) {
    return distributionCache.get(el)?.upperInclusive[index] ?? index === buckets.length - 1;
  }
  const cache = bucketCache.get(el)!;
  if (cache.upperInclusive) return cache.upperInclusive[index] ?? false;
  return cache.closure === 'right' || index === buckets.length - 1;
}

/** Places a sample value into the current rendered bin index, accounting for `binClosure` and tail bins. */
export function histogramSampleBucketIndex(el: HistogramBucketSource, value: number): number {
  const buckets = binnedBuckets(el);
  if (!buckets.length || !Number.isFinite(value)) return -1;
  const cache = bucketCache.get(el);
  if (!cache) return -1;
  if (cache.edges == null) {
    const [lo, hi] = cache.domain;
    return histogramBucketIndex(value, lo, hi, buckets.length, cache.closure);
  }
  if (value < cache.edges[0]!) return cache.hasUnderflowTail ? 0 : -1;
  if (value > cache.edges[cache.edges.length - 1]!) return cache.hasOverflowTail ? buckets.length - 1 : -1;
  const interior = explicitHistogramBucketIndex(value, cache.edges, cache.closure);
  return interior < 0 ? -1 : interior + (cache.hasUnderflowTail ? 1 : 0);
}

export function binnedBuckets(el: HistogramBucketSource): HistogramBucket[] {
  const locale = (el as unknown as { effectiveLocale: string }).effectiveLocale;
  const withTailBins = Boolean(el.withTailBins);
  const closure = effectiveClosure(el);
  const distribution = el.distribution;
  if (distribution != null) {
    const generation = distributionGenerations.get(el);
    const cached = distributionCache.get(el);
    if (cached?.source === distribution && cached.locale === locale && cached.withTailBins === withTailBins) return cached.buckets;
    let buckets: HistogramBucket[];
    let edges: readonly number[] = [];
    let upperInclusive: readonly boolean[] = [];
    try {
      const snapshot = snapshotHistogramDistribution(distribution);
      const resolved = resolveDistributionBins(snapshot, withTailBins);
      buckets = distributionBuckets(snapshot, locale, withTailBins);
      edges = resolved.edges;
      upperInclusive = resolved.upperInclusive;
    }
    catch { buckets = []; }
    // Descriptor traps can replace or explicitly refresh the source during capture.
    if (el.distribution === distribution && distributionGenerations.get(el) === generation) {
      distributionCache.set(el, { source: distribution, locale, withTailBins, buckets, edges, upperInclusive });
    }
    return buckets;
  }
  const values = rawValues(el);
  const bins = normalizeHistogramBinCount(el.bins);
  const edges = el.binEdges ?? null;
  const cached = bucketCache.get(el);
  if (
    cached &&
    cached.values === values &&
    cached.edges === edges &&
    cached.bins === bins &&
    cached.locale === locale &&
    cached.closure === closure &&
    cached.withTailBins === withTailBins
  ) {
    return cached.buckets;
  }
  if (edges !== null) {
    const resolved = fixedBuckets(values, edges, locale, closure, withTailBins);
    bucketCache.set(el, {
      values, bins, edges, locale, closure, withTailBins,
      resolvedEdges: resolved.resolvedEdges,
      upperInclusive: resolved.upperInclusive,
      hasUnderflowTail: resolved.hasUnderflowTail,
      hasOverflowTail: resolved.hasOverflowTail,
      domain: [edges[0]!, edges[edges.length - 1]!],
      buckets: resolved.buckets,
    });
    return resolved.buckets;
  }
  let lo = Infinity;
  let hi = -Infinity;
  let finiteCount = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (Number.isFinite(v)) {
      finiteCount++;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const finite = finiteCount === values.length ? values : values.filter(Number.isFinite);
  const domain: readonly [number, number] = finiteCount > 0 ? [lo, hi] : [Infinity, -Infinity];
  const buckets = histogramBucketsInDomain(finite, bins, domain, locale, closure);
  bucketCache.set(el, {
    values, bins, edges, locale, closure, withTailBins,
    hasUnderflowTail: false, hasOverflowTail: false, domain, buckets,
  });
  return buckets;
}
