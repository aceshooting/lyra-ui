import { niceStep } from '../../../internal/chart-ticks.js';
import { decimalPlaces } from '../../../internal/numbers.js';

// Value-axis domains and ticks for the lightweight chart.

/**
 * Position of `value` on a base-10 logarithmic value axis spanning `lo`..`hi`, as a `[0, 1]`
 * fraction.
 *
 * A log axis cannot place zero or a negative (`log(0)` is `-Infinity`), so the domain floor is the
 * smallest positive bound available and anything at or below it pins to `0` rather than flying off
 * the plot -- the SVG renderer has no Chart.js-style "drop the point" behavior to fall back on, and
 * an -Infinity coordinate would blank the whole series. Degenerate domains fall back to the linear
 * fraction, so a mis-set axis degrades instead of producing NaN geometry.
 */
export function logDomainFraction(value: number, lo: number, hi: number): number {
  const top = Math.max(hi, 0);
  if (!Number.isFinite(top) || top <= 0) return domainFraction(value, lo, hi);
  // The only caller passes logDomainFloor(), which always resolves a positive floor.
  const bottom = lo;
  if (!Number.isFinite(bottom) || bottom <= 0 || bottom >= top) {
    return domainFraction(value, lo, hi);
  }
  if (!Number.isFinite(value) || value <= bottom) return 0;
  if (value >= top) return 1;
  // Nearby endpoints can have identical rounded logarithms. Relative differences retain their
  // significant bits, while log1p keeps the logarithm accurate for a narrow domain.
  const relativeSpan = (top - bottom) / bottom;
  const fraction = relativeSpan <= 1
    ? Math.log1p((value - bottom) / bottom) / Math.log1p(relativeSpan)
    : (Math.log10(value) - Math.log10(bottom)) / (Math.log10(top) - Math.log10(bottom));
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
}

/**
 * The power of ten strictly below a positive `value` (one more decade down when `value` is itself
 * a power of ten). Values too close to the subnormal range to have a representable lower decade
 * keep `value` itself, the previous floor.
 */
export function decadeBelow(value: number): number {
  let floor = 10 ** Math.floor(Math.log10(value));
  if (floor >= value) floor /= 10;
  return Number.isFinite(floor) && floor > 0 && floor < value ? floor : value;
}

export function domainFraction(value: number, lo: number, hi: number): number {
  const span = hi - lo;
  if (Number.isFinite(span) && span > 0) {
    return Math.min(1, Math.max(0, (value - lo) / span));
  }
  const scale = Math.max(Math.abs(value), Math.abs(lo), Math.abs(hi), 1);
  const scaledSpan = hi / scale - lo / scale;
  if (!Number.isFinite(scaledSpan) || scaledSpan <= 0) return 0;
  const fraction = (value / scale - lo / scale) / scaledSpan;
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
}

/**
 * Multiplying a decimal step back out leaves binary noise (3 * 0.1 is 0.30000000000000004). Snaps
 * a grid value to the decimal places the step itself carries, so a custom tick formatter receives
 * grid values.
 */
function snapToStep(value: number, step: number): number {
  const places = decimalPlaces(step);
  // toFixed supports at most 100 places. Clamping a smaller step to that precision would erase
  // the entire domain, so preserve its representable values instead.
  return Number.isFinite(step) && step > 0 && places <= 100
    ? Number(value.toFixed(places))
    : value;
}

function safeDomainTicks(lo: number, hi: number, count: number): number[] {
  const ticks: number[] = [];
  const total = Math.max(1, count);
  for (let index = 0; index <= total; index++) {
    const ratio = index / total;
    // No clean step exists on this fallback path; 15 significant digits still drop the binary
    // noise of the interpolation (0.3 * 0.75 is 0.22499999999999998).
    const value = index === 0 ? lo : index === total ? hi : Number((lo * (1 - ratio) + hi * ratio).toPrecision(15));
    if (Number.isFinite(value) && ticks.at(-1) !== value) ticks.push(value);
  }
  return ticks;
}

/** Readable positive ticks inside the unchanged logarithmic domain, including both bounds. */
export function logarithmicTicks(lo: number, hi: number, count: number): number[] | undefined {
  if (!(lo > 0 && hi > lo) || !Number.isFinite(lo) || !Number.isFinite(hi)) return undefined;
  const start = Math.log10(lo);
  const end = Math.log10(hi);
  const span = end - start;
  if (!(span > 0)) return undefined;
  const decades = span >= 1;
  const step = decades ? Math.ceil(span / count) : niceStep(hi - lo, count);
  if (!Number.isFinite(step) || step <= 0) return [...new Set(safeDomainTicks(lo, hi, count))];
  const ticks = [lo];
  // Keep the first and last interior tick clear of the exact bounds as well as one another.
  const minimumGap = decades ? step / 2 : span / (count * 2);
  const first = Math.ceil((decades ? start : lo) / step);
  for (let index = 0; index <= count + 1; index++) {
    const value = decades ? 10 ** ((first + index) * step) : snapToStep((first + index) * step, step);
    if (!Number.isFinite(value) || value >= hi) break;
    if (value <= ticks.at(-1)!) continue;
    const logarithm = Math.log10(value);
    if (logarithm - Math.log10(ticks.at(-1)!) >= minimumGap && end - logarithm >= minimumGap) {
      ticks.push(value);
    }
  }
  ticks.push(hi);
  return ticks;
}

/** Nice-rounded [lo, hi, ticks[]] for an axis covering `dataLo..dataHi`. */
export function niceDomain(dataLo: number, dataHi: number, beginAtZero: boolean, count: number) {
  let lo = beginAtZero ? Math.min(0, dataLo) : dataLo;
  let hi = beginAtZero ? Math.max(0, dataHi) : dataHi;
  if (lo === hi) {
    if (Math.abs(lo) <= Number.MAX_VALUE / 2 && lo - 1 !== lo && hi + 1 !== hi) {
      lo -= 1;
      hi += 1;
    } else {
      const pad = Math.max(1, Math.abs(lo) * 0.1);
      const nextLo = lo - pad;
      const nextHi = hi + pad;
      if (Number.isFinite(nextLo) && Number.isFinite(nextHi) && nextHi > nextLo) {
        lo = nextLo;
        hi = nextHi;
      } else {
        lo = lo > 0 ? lo / 2 : lo;
        hi = hi < 0 ? hi / 2 : hi;
      }
    }
  }
  const span = hi - lo;
  if (!Number.isFinite(span)) return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  const step = niceStep(span, count);
  if (!Number.isFinite(step) || step <= 0) {
    return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  }
  // Snapping the bounds too keeps a noisy upper bound from adding a duplicate last tick.
  const snap = (value: number): number => snapToStep(value, step);
  const roundedLo = snap(Math.floor(lo / step) * step);
  const roundedHi = snap(Math.ceil(hi / step) * step);
  // Floating-point multiplication can round an outward step back inside a narrow domain.
  if (Number.isFinite(roundedLo)) lo = Math.min(lo, roundedLo);
  if (Number.isFinite(roundedHi)) hi = Math.max(hi, roundedHi);
  const slots = Math.floor((hi - lo) / step);
  if (!Number.isFinite(slots) || slots < 0 || slots > 100) {
    return { lo, hi, ticks: safeDomainTicks(lo, hi, count) };
  }
  const ticks: number[] = [];
  for (let index = 0; index <= slots; index++) {
    const value = snap(lo + index * step);
    if (Number.isFinite(value) && ticks.at(-1) !== value) ticks.push(value);
  }
  if (ticks.at(-1) !== hi) ticks.push(hi);
  return { lo, hi, ticks };
}
