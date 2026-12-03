import { clamp, finiteMidpoint } from '../../../internal/numbers.js';

/** `<lr-scatter-chart>` point-color ramp. `none` keeps the categorical series colors. */
export type LyraScatterColorScale = 'none' | 'sequential' | 'diverging';

/** A resolved color domain; `midpoint` is the diverging neutral value inside `[min, max]`. */
export interface ScatterColorDomain {
  readonly min: number;
  readonly max: number;
  readonly midpoint: number;
}

/** The largest quantized class count `color-steps` accepts. */
export const MAX_SCATTER_COLOR_STEPS = 32;

export function normalizeScatterColorScale(value: unknown): LyraScatterColorScale {
  return value === 'sequential' || value === 'diverging' ? value : 'none';
}

/** `0` for a continuous ramp, otherwise a class count in `2..MAX_SCATTER_COLOR_STEPS`. */
export function scatterColorSteps(steps: number): number {
  if (!Number.isFinite(steps)) return 0;
  const count = Math.trunc(steps);
  return count < 2 ? 0 : Math.min(count, MAX_SCATTER_COLOR_STEPS);
}

/**
 * Resolves the domain from explicit bounds, filling an unset side from the observed values.
 * Inverted explicit bounds are ordered; a diverging midpoint defaults to the domain centre and is
 * clamped into it. `undefined` when no finite bound exists.
 */
export function scatterColorDomain(
  values: Iterable<number>,
  explicitMin: number | null,
  explicitMax: number | null,
  midpoint: number | null,
): ScatterColorDomain | undefined {
  const fixedMin = typeof explicitMin === 'number' && Number.isFinite(explicitMin) ? explicitMin : undefined;
  const fixedMax = typeof explicitMax === 'number' && Number.isFinite(explicitMax) ? explicitMax : undefined;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  if (fixedMin === undefined || fixedMax === undefined) {
    for (const value of values) {
      if (!Number.isFinite(value)) continue;
      if (value < low) low = value;
      if (value > high) high = value;
    }
  }
  let min = fixedMin ?? low;
  let max = fixedMax ?? high;
  if (!Number.isFinite(min) && Number.isFinite(max)) min = max;
  if (!Number.isFinite(max) && Number.isFinite(min)) max = min;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined;
  if (min > max) [min, max] = [max, min];
  const centre = typeof midpoint === 'number' && Number.isFinite(midpoint) ? midpoint : finiteMidpoint(min, max);
  return { min, max, midpoint: clamp(centre, min, max) };
}

/** Where `value` sits between `from` and `to`, in `0..1`; a degenerate span is its centre. */
function span(value: number, from: number, to: number): number {
  if (!(to > from)) return 0.5;
  const width = to - from;
  const ratio = Number.isFinite(width)
    ? (value - from) / width
    : (value / 2 - from / 2) / (to / 2 - from / 2);
  return clamp(ratio, 0, 1);
}

/**
 * The ramp position in `0..1` for a finite value: linear over the domain for `sequential`, and
 * piecewise linear for `diverging` so `midpoint` lands exactly on the neutral middle stop. With
 * `steps`, the position snaps to one of that many evenly spaced classes.
 */
export function scatterColorPosition(
  value: number,
  domain: ScatterColorDomain,
  scale: Exclude<LyraScatterColorScale, 'none'>,
  steps = 0,
): number {
  const clamped = clamp(Number.isFinite(value) ? value : domain.midpoint, domain.min, domain.max);
  let position: number;
  if (scale === 'sequential') position = span(clamped, domain.min, domain.max);
  else if (clamped <= domain.midpoint) position = domain.midpoint > domain.min ? span(clamped, domain.min, domain.midpoint) / 2 : 0.5;
  else position = 0.5 + span(clamped, domain.midpoint, domain.max) / 2;
  const classes = scatterColorSteps(steps);
  if (!classes) return position;
  return Math.min(classes - 1, Math.floor(position * classes)) / (classes - 1);
}
