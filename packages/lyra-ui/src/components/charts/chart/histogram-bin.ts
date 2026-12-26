import { getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveActiveOrExplicitLocale } from '../../../internal/localization-runtime-core.js';
import { finiteInterpolate, finiteRatio } from '../../../internal/numbers.js';
import { chartValueFractionDigits, significantFractionDigits } from '../../../internal/chart-number-format.js';

export interface HistogramBucket {
  label: string;
  count: number;
}

/** Which boundary each interior histogram interval includes: `'left'` is `[lo, hi)`, `'right'` is `(lo, hi]`. */
export type LyraHistogramBinClosure = 'left' | 'right';

const MAX_HISTOGRAM_BINS = 1_000;
const LEFT_TO_RIGHT_ISOLATE = '\u2066';
const POP_DIRECTIONAL_ISOLATE = '\u2069';

/** Converts an untyped bucket count to a bounded, non-negative integer. */
export function normalizeHistogramBinCount(binCount: unknown): number {
  let numeric: number;
  try {
    numeric = typeof binCount === 'number' ? binCount : Number(binCount);
  } catch {
    return 0; // an object whose conversion throws is not a count
  }
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(MAX_HISTOGRAM_BINS, Math.max(0, Math.floor(numeric)));
}

/** Formats bin boundaries with enough precision to distinguish adjacent values. */
export function histogramNumberFormat(locale: string | undefined, width: number, constant?: number): Intl.NumberFormat {
  const magnitude = Math.abs(constant ?? width);
  if (magnitude > 0 && magnitude < 1e-18) {
    return getNumberFormat(locale, { notation: 'scientific', maximumSignificantDigits: 17 });
  }
  return getNumberFormat(locale, { maximumFractionDigits: constant === undefined
    ? significantFractionDigits(width, 2)
    : chartValueFractionDigits(constant) });
}

/** Splits `values` into `binCount` equal-width buckets and counts membership.
 *  Non-finite `binCount` (or <= 0) yields no buckets; a fractional `binCount`
 *  is floored and an excessive count is capped; non-finite samples in
 *  `values` are dropped rather than corrupting bucket-index math. Pass a BCP 47
 *  `locale` to localize the generated range labels -- an omitted value (or `'auto'`) resolves to
 *  the page's active `setLyraLocale()` locale the same way `utilities/format.ts`'s helpers do
 *  (see `resolveActiveOrExplicitLocale()`), falling back to `'en'` only once none has been set;
 *  an explicit tag always stays authoritative. `<lr-histogram>` itself is unaffected -- it always
 *  passes its own resolved `effectiveLocale` here. Range bounds show two significant digits of the
 *  bin width (no fraction digits once the width reaches 10) and never a forced trailing zero. */
export function binValues(
  values: readonly number[],
  binCount: number,
  locale?: string,
  closure: LyraHistogramBinClosure = 'left',
): HistogramBucket[] {
  if (!Array.isArray(values)) return [];
  const finite = values.filter(Number.isFinite);
  return histogramBucketsInDomain(finite, normalizeHistogramBinCount(binCount), histogramDomain(finite), locale, closure);
}

/** @internal */
export function histogramDomain(finite: readonly number[]): readonly [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const value of finite) {
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  return [lo, hi];
}

export function histogramBucketIndex(
  value: number, lo: number, hi: number, bins: number, closure: LyraHistogramBinClosure = 'left',
): number {
  if (lo === hi) return 0;
  if (closure === 'right') {
    const estimate = Math.min(bins - 1, Math.max(0, Math.ceil(finiteRatio(value, lo, hi) * bins) - 1));
    if ((estimate === 0 || finiteInterpolate(lo, hi, estimate / bins) < value) &&
        value <= finiteInterpolate(lo, hi, (estimate + 1) / bins)) return estimate;
    let left = 0;
    let right = bins - 1;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      if (value <= finiteInterpolate(lo, hi, (middle + 1) / bins)) right = middle;
      else left = middle + 1;
    }
    return left;
  }
  const estimate = Math.min(bins - 1, Math.max(0, Math.floor(finiteRatio(value, lo, hi) * bins)));
  // Rounded interpolation can put an exact edge on the other side of the ratio estimate.
  if (finiteInterpolate(lo, hi, estimate / bins) <= value &&
      (estimate === bins - 1 || value < finiteInterpolate(lo, hi, (estimate + 1) / bins))) return estimate;
  let left = 0;
  let right = bins - 1;
  while (left < right) {
    const middle = Math.ceil((left + right) / 2);
    if (finiteInterpolate(lo, hi, middle / bins) <= value) left = middle;
    else right = middle - 1;
  }
  return left;
}

export function histogramBucketsInDomain(
  finite: readonly number[],
  bins: number,
  [lo, hi]: readonly [number, number],
  locale?: string,
  closure: LyraHistogramBinClosure = 'left',
): HistogramBucket[] {
  if (!finite.length || bins <= 0) return [];
  const constant = hi === lo;
  const resolvedLocale = resolveActiveOrExplicitLocale(locale);
  // Two significant digits of the bin width tell adjacent edges apart (none for widths of 10 and
  // above); a constant domain keeps three significant digits of its value. No forced trailing zero.
  const width = hi / bins - lo / bins;
  const numberFormat = histogramNumberFormat(resolvedLocale, width, constant ? lo : undefined);
  if (constant) {
    // A constant domain contains one truthful bucket. In particular, `MAX_VALUE + 1` is still
    // `MAX_VALUE`, so fabricating `binCount` ranges from that synthetic upper edge produces
    // repeated zero-width labels. Returning the single value also avoids implying a spread that
    // does not exist for ordinary constant input.
    return [{
      label: `${LEFT_TO_RIGHT_ISOLATE}${numberFormat.format(lo)}${POP_DIRECTIONAL_ISOLATE}`,
      count: finite.length,
    }];
  }
  const labelHi = hi;
  const formatRange = (
    numberFormat as Intl.NumberFormat & {
      formatRange?: (start: number, end: number) => string;
    }
  ).formatRange?.bind(numberFormat);

  const edges = new Float64Array(bins + 1);
  for (let i = 0; i <= bins; i++) edges[i] = finiteInterpolate(lo, labelHi, i / bins);
  const buckets: HistogramBucket[] = Array.from({ length: bins }, (_, i) => ({
    label: `${LEFT_TO_RIGHT_ISOLATE}${
      formatRange
        ? formatRange(edges[i]!, edges[i + 1]!)
        : `${numberFormat.format(edges[i]!)}–${numberFormat.format(edges[i + 1]!)}`
    }${POP_DIRECTIONAL_ISOLATE}`,
    count: 0,
  }));

  const span = hi - lo;
  const invSpan = Number.isFinite(span) && span > 0 ? bins / span : 0;
  const right = closure === 'right';
  const last = bins - 1;
  for (let i = 0; i < finite.length; i++) {
    const v = finite[i]!;
    let idx = invSpan > 0
      ? Math.min(last, Math.max(0, right ? Math.ceil((v - lo) * invSpan) - 1 : Math.floor((v - lo) * invSpan)))
      : -1;
    if (
      idx < 0 ||
      !(right
        ? (idx === 0 || edges[idx]! < v) && v <= edges[idx + 1]!
        : edges[idx]! <= v && (idx === last || v < edges[idx + 1]!))
    ) {
      idx = histogramBucketIndex(v, lo, hi, bins, closure);
    }
    buckets[idx]!.count++;
  }
  return buckets;
}
