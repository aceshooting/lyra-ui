import type { StyleInfo } from '../../../internal/style-map.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteNumber, finiteRange, finiteRatio } from '../../../internal/numbers.js';

/** Upper bound on the number of `step` intervals `with-markers` will draw.
 *  A legitimate fractional step (`step="1e-7"` over `[0, 1]`) implies ten
 *  million ticks, which would be indistinguishable visually and would hang
 *  the page while it built the nodes — beyond this ceiling the tick grid is
 *  dropped entirely rather than half-drawn. */
const MAX_MARKER_INTERVALS = 100;

/** Upper bound on the `marks` entries read per render, so a sparse or hostile array cannot stall it. */
const MAX_MARKS = 10_000;

/** Projected mark tick position along the slider axis. */
export interface SliderMarkPosition {
  readonly percent: number;
  readonly label: string | undefined;
}

/** Ordered finite domain `[lo, hi]` from raw `min`/`max` bounds. */
export function sliderDomain(min: number, max: number): { readonly lo: number; readonly hi: number } {
  const safeMin = finiteNumber(min, 0);
  const safeMax = finiteNumber(max, 100);
  return { lo: Math.min(safeMin, safeMax), hi: Math.max(safeMin, safeMax) };
}

/** Projects a value onto `[0, 100]` within `[lo, hi]`. */
export function sliderPercentOf(value: number, lo: number, hi: number): number {
  const safeValue = finiteRange(value, lo, lo, hi);
  return finiteRatio(safeValue, lo, hi) * 100;
}

/** Adds a signed step count without allowing IEEE-754 overflow to reverse direction. */
export function directionalSliderStep(
  current: number,
  count: number,
  step: number,
  lo: number,
  hi: number,
): number {
  const direction = Math.sign(count);
  const span = hi - lo;
  // A domain wider than Number.MAX_VALUE overflows `hi - lo`; scale each bound first instead.
  const unstepped = Number.isFinite(span) ? span / 100 : hi / 100 - lo / 100;
  const magnitude = (step > 0 ? step : unstepped) * Math.abs(count);
  if (!Number.isFinite(magnitude)) return direction > 0 ? hi : lo;
  const candidate = current + direction * magnitude;
  return Number.isFinite(candidate) ? candidate : direction > 0 ? hi : lo;
}

/** Intrinsic owner-realm FormData string extraction safe against shadowed `.values`. */
export function readSliderFormDataStrings(ownerView: (Window & typeof globalThis) | null, value: unknown): string[] | null {
  if (value === null || typeof value !== 'object') return null;
  const FormDataCtor = ownerView?.FormData;
  if (!FormDataCtor) return null;
  try {
    const iterator = FormDataCtor.prototype.values.call(value as FormData);
    const strings: string[] = [];
    for (const entry of iterator) {
      if (typeof entry === 'string') strings.push(entry);
    }
    return strings;
  } catch {
    return null;
  }
}

/** Positions one absolutely-placed child along the slider's value axis. */
export function sliderAxisOffsetStyle(percent: number, vertical: boolean): StyleInfo {
  return vertical
    ? { 'inset-block-end': `${percent}%` }
    : { 'inset-inline-start': `${percent}%` };
}

/** Computes the filled indicator's axis start and span styles. */
export function sliderIndicatorStyle(
  startPercent: number,
  endPercent: number,
  vertical: boolean,
): StyleInfo {
  const span = Math.max(0, endPercent - startPercent);
  return vertical
    ? { 'inset-block-end': `${startPercent}%`, 'block-size': `${span}%` }
    : { 'inset-inline-start': `${startPercent}%`, 'inline-size': `${span}%` };
}

/** Tick positions (as percentages) for `with-markers`, or an empty list when
 *  the grid is unstepped or too dense to draw. */
export function computeSliderMarkerPercents(
  withMarkers: boolean,
  stepValue: number,
  lo: number,
  hi: number,
): number[] {
  if (!withMarkers) return [];
  const step = finiteRange(stepValue, 0, 0);
  if (step <= 0 || !(hi > lo)) return [];
  const span = hi - lo;
  const finiteSpan = Number.isFinite(span);
  // A domain wider than Number.MAX_VALUE overflows `hi - lo`; divide each bound by the step first.
  const ratio = finiteSpan ? span / step : hi / step - lo / step;
  const intervals = Math.floor(ratio + Number.EPSILON * Math.max(1, Math.abs(ratio)) * 4);
  if (!Number.isFinite(intervals) || intervals < 1 || intervals > MAX_MARKER_INTERVALS) return [];
  return Array.from({ length: intervals + 1 }, (_unused, index) =>
    finiteSpan ? finiteRatio(lo + index * step, lo, hi) * 100 : Math.min(100, (index / ratio) * 100),
  );
}

/** Projects in-domain `marks` into sorted axis percentages with safe own-data property reads. */
export function projectSliderMarkPositions(
  marks: unknown,
  lo: number,
  hi: number,
): readonly SliderMarkPosition[] {
  if (!(hi > lo)) return [];
  const positions = projectFrozenRows<SliderMarkPosition>(
    marks,
    (mark) => {
      if (mark === null || typeof mark !== 'object') return undefined;
      const value = readOwnDataValue(mark, 'value');
      if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi) return undefined;
      const label = readOwnDataValue(mark, 'label');
      return {
        percent: finiteRatio(value, lo, hi) * 100,
        label: typeof label === 'string' && label.trim() !== '' ? label : undefined,
      };
    },
    MAX_MARKS,
    [],
  );
  return Object.freeze([...positions].sort((a, b) => a.percent - b.percent));
}
