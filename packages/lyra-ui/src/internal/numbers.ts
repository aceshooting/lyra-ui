/** The largest delay browsers can represent reliably with setTimeout. */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/** Returns a finite number or the supplied finite fallback. */
export function finiteNumber(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : Number.isFinite(fallback) ? fallback : 0;
}

/** Returns a finite value clamped to the requested range, ordering inverted endpoints first. */
export function finiteRange(
  value: number,
  fallback: number,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
): number {
  const safeFallback = finiteNumber(fallback, 0);
  const safeMin = Number.isFinite(min) ? min : Number.NEGATIVE_INFINITY;
  const safeMax = Number.isFinite(max) ? max : Number.POSITIVE_INFINITY;
  const safeValue = finiteNumber(value, safeFallback);
  const lower = Math.min(safeMin, safeMax);
  const upper = Math.max(safeMin, safeMax);
  return Math.min(upper, Math.max(lower, safeValue));
}

/**
 * Clamps `value` into `[min, max]` (bounds in order). `NaN` yields `min`, and an infinite value
 * yields the bound on its side, so finite bounds always give a finite result.
 */
export function clamp(value: number, min: number, max: number): number {
  return value > min ? (value < max ? value : max) : min;
}

/**
 * Clamps an index into `[0, count - 1]` for an item count such as an array length, truncating a
 * fractional index; `-1` when there is no item. `NaN` yields `0` and an infinite index the nearer end.
 */
export function clampIndex(index: number, count: number): number {
  return count > 0 ? clamp(Math.trunc(index), 0, count - 1) : -1;
}

/**
 * Clamps `index` with {@link clampIndex}, then moves to the nearest index for which `disabled`
 * is false, searching forward first and then backward. `-1` when every index is disabled.
 */
export function nearestEnabledIndex(
  index: number,
  count: number,
  disabled: (index: number) => boolean,
): number {
  // clampIndex() inlined: this is often a bundle's only index helper.
  const start = index > 0 && count > 1 ? (index < count ? Math.trunc(index) : count - 1) : 0;
  for (let next = start; next < count; next += 1) if (!disabled(next)) return next;
  for (let next = start - 1; next >= 0; next -= 1) if (!disabled(next)) return next;
  return -1;
}

/** Returns a finite integer, truncating fractional input and clamping it. */
export function finiteInteger(
  value: number,
  fallback: number,
  min = Number.MIN_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER,
): number {
  return Math.trunc(finiteRange(value, fallback, min, max));
}

/** Returns a finite, non-negative integer suitable for a count or index. */
export function finiteCount(value: number, fallback = 0, max = Number.MAX_SAFE_INTEGER): number {
  // A NaN, negative or unsafe ceiling never widens the result past the safe non-negative range.
  const upper = Number.isNaN(max) ? Number.MAX_SAFE_INTEGER : Math.min(Math.max(0, max), Number.MAX_SAFE_INTEGER);
  return finiteInteger(value, Math.max(0, fallback), 0, upper);
}

/** Returns a positive integer input or the caller's configured fallback. */
export function positiveInteger(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

/** Returns a finite timer duration, capped at the browser timer ceiling. */
export function finiteDuration(
  value: number,
  fallback: number,
  min = 0,
  max = MAX_TIMEOUT_MS,
): number {
  // Both bounds stay at or below the ceiling, so neither a non-finite maximum nor an inverted pair lifts it.
  const upper = !Number.isFinite(max) ? MAX_TIMEOUT_MS : Math.min(max, MAX_TIMEOUT_MS);
  return finiteRange(value, fallback, Math.min(min, MAX_TIMEOUT_MS), upper);
}

/**
 * Returns `value`'s clamped position from `start` (0) to `end` (1) without
 * overflowing when the finite endpoints span the full number range.
 */
export function finiteRatio(
  value: number,
  start: number,
  end: number,
  fallback = 0,
): number {
  const safeFallback = Math.min(1, Math.max(0, finiteNumber(fallback, 0)));
  if (!Number.isFinite(value) || !Number.isFinite(start) || !Number.isFinite(end)) {
    return safeFallback;
  }
  if (start === end) return safeFallback;

  const reversed = start > end;
  const lo = reversed ? end : start;
  const hi = reversed ? start : end;
  let ratio: number;
  if (value <= lo) ratio = 0;
  else if (value >= hi) ratio = 1;
  else {
    const span = hi - lo;
    if (Number.isFinite(span) && span > 0) {
      ratio = (value - lo) / span;
    } else {
      const scale = Math.max(Math.abs(lo), Math.abs(hi), 1);
      const scaledLo = lo / scale;
      const scaledHi = hi / scale;
      ratio = (value / scale - scaledLo) / (scaledHi - scaledLo);
    }
    ratio = Math.min(1, Math.max(0, finiteNumber(ratio, safeFallback)));
  }
  return reversed ? 1 - ratio : ratio;
}

/**
 * Interpolates between two finite endpoints without forming an overflowing
 * `end - start` intermediate. The ratio is clamped to `[0, 1]`.
 */
export function finiteInterpolate(start: number, end: number, ratio: number): number {
  const safeStart = finiteNumber(start, 0);
  const safeEnd = finiteNumber(end, safeStart);
  const t = Math.min(1, Math.max(0, finiteNumber(ratio, 0)));
  if (t === 0 || safeStart === safeEnd) return safeStart;
  if (t === 1) return safeEnd;

  // Both forms stay finite: a finite span scaled by t in (0, 1) lands between the endpoints, and a
  // span only overflows for endpoints of opposite sign, whose weighted terms then cancel.
  const span = safeEnd - safeStart;
  const result = Number.isFinite(span)
    ? safeStart + span * t
    : safeStart * (1 - t) + safeEnd * t;
  return Math.min(Math.max(result, Math.min(safeStart, safeEnd)), Math.max(safeStart, safeEnd));
}

/** Returns the arithmetic midpoint of two finite values without overflowing their difference. */
export function finiteMidpoint(start: number, end: number): number {
  return finiteInterpolate(start, end, 0.5);
}

/** Finds the numeric extent in one pass, skipping `NaN` and non-numeric holes wherever they sit; `null` when nothing remains. */
export function minMax(values: readonly number[]): [number, number] | null {
  let lo = Number.NaN;
  let hi = Number.NaN;
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!;
    if (typeof value !== 'number' || Number.isNaN(value)) continue;
    if (!(value >= lo)) lo = value;
    if (!(value <= hi)) hi = value;
  }
  return Number.isNaN(lo) ? null : [lo, hi];
}

export interface PointExtent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Scans point coordinates without allocating mapped arrays, skipping a point with a `NaN` or
 * non-numeric coordinate wherever it sits; returns `null` when no point remains. */
export function extent<T>(
  points: Iterable<T>,
  x: (point: T) => number,
  y: (point: T) => number,
): PointExtent | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPoint = false;
  for (const point of points) {
    const px = x(point);
    const py = y(point);
    if (typeof px !== 'number' || typeof py !== 'number' || Number.isNaN(px) || Number.isNaN(py)) continue;
    if (!hasPoint) {
      minX = maxX = px;
      minY = maxY = py;
      hasPoint = true;
      continue;
    }
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  return hasPoint ? { minX, maxX, minY, maxY } : null;
}

/** Adds finite values, saturating at the largest representable magnitude on overflow. */
export function finiteAdd(left: number, right: number, fallback = 0): number {
  const safeLeft = finiteNumber(left, fallback);
  const safeRight = finiteNumber(right, 0);
  const result = safeLeft + safeRight;
  if (Number.isFinite(result)) return result;
  return safeLeft < 0 && safeRight < 0 ? -Number.MAX_VALUE : Number.MAX_VALUE;
}

/** Whether `key` is one of the four arrow keys. */
export function isArrowKey(key: string): boolean {
  return (
    key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowLeft' || key === 'ArrowDown'
  );
}

/** Keys a slider-style control's onKeyDown acts on and onKeyUp commits after
 *  — arrow keys plus the WAI-ARIA APG slider pattern's Home/End/PageUp/
 *  PageDown shortcuts. */
export function isSliderKey(key: string): boolean {
  return (
    isArrowKey(key) || key === 'Home' || key === 'End' || key === 'PageUp' || key === 'PageDown'
  );
}

/** Number of decimal places implied by `n`, including exponent notation.
 *  `0.1` -> 1, `5` -> 0, and `1e-7` -> 7. Used to round a stepped value back
 *  to the precision `n` itself implies, instead of leaving binary
 *  floating-point noise in place. */
export function decimalPlaces(n: number): number {
  if (!Number.isFinite(n) || n === 0) return 0;
  // safe: toExponential() always yields `<mantissa>e<exp>`, so split()'s index 0
  // (mantissa) is always present; the `= ''` default never actually fires.
  const [mantissa = '', exponentText] = n.toExponential().split('e');
  const mantissaPlaces = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  return Math.max(0, mantissaPlaces - Number(exponentText));
}
