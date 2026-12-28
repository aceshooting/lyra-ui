import { finiteInterpolate, finiteRange, finiteRatio } from '../../../internal/numbers.js';
import type { CanonicalMapChoropleth } from './map-data-layer-model.js';
import { normalizeMapLegendGradient } from './map-descriptor-values.js';
import { EMPTY_LEGEND_GRADIENT_TICKS, normalizeMapLegendGradientTicks } from './map-legend-model.js';
import type { LyraMapChoroplethInterpolation, LyraMapLegendEntry, LyraMapLegendGradientTick, LyraMapLegendPattern } from './map-types.js';

// Derives the choropleth legend and its gradient from the same scale the fill layer paints.

/**
 * Exponential base for `'logarithmic'` choropleth interpolation.
 *
 * maplibre-gl has no `['log']` interpolation type; `['exponential', base]` with a base below 1 is
 * the documented way to weight the ramp toward the low end of the domain, which is the visual
 * effect a log scale is wanted for. 0.25 spreads a heavy-tailed distribution's mass across the
 * palette without collapsing the top of the range into a single band.
 */
export const CHOROPLETH_LOG_INTERPOLATION_BASE = 0.25;

/** Number of exact MapLibre interpolation samples retained per legend interval. The public stop
 * count is already bounded, so this remains a bounded amount of inline gradient data. */
const CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL = 8;

/** Data distance over which the logarithmic curve covers half of its way to the next color. Samples
 * are no further apart, since on a wide interval almost the whole change lies at its low end. */
const CHOROPLETH_LOG_HALF_DISTANCE = Math.log(0.5) / Math.log(CHOROPLETH_LOG_INTERPOLATION_BASE);

/** MapLibre's exponential interpolation factor, kept in lockstep with the expression emitted for
 * a logarithmic choropleth. */
function choroplethLogInterpolationFactor(input: number, lower: number, upper: number): number {
  const difference = upper - lower;
  if (!(difference > 0)) return 0;
  const progress = input - lower;
  const denominator = Math.pow(CHOROPLETH_LOG_INTERPOLATION_BASE, difference) - 1;
  const factor = (Math.pow(CHOROPLETH_LOG_INTERPOLATION_BASE, progress) - 1) / denominator;
  // A gap too small for the exponential to differ from 1 underflows the denominator to zero; the
  // curve is indistinguishable from a straight line there, so the linear ratio is the exact limit.
  return denominator !== 0 && Number.isFinite(factor)
    ? finiteRange(factor, 0, 0, 1)
    : finiteRatio(input, lower, upper);
}

export function compactGradientPercent(value: number): string {
  return String(Math.round(Math.min(100, Math.max(0, value)) * 10_000) / 10_000);
}

/**
 * Builds the continuous legend image. Linear choropleths retain the authored stops verbatim;
 * logarithmic choropleths sample the same exponential factor MapLibre evaluates and place those
 * mixed colors at their true data positions. CSS gradients have no exponential easing primitive,
 * so bounded sampling is the narrow way to keep the visible key truthful.
 */
export function choroplethLegendGradientImage(
  stops: readonly (readonly [number, string])[],
  interpolation: LyraMapChoroplethInterpolation | undefined,
): string {
  const lo = stops[0]!;
  const hi = stops[stops.length - 1]!;
  const hasRange = hi[0] > lo[0];
  const stopPercent = (value: number, index: number): number =>
    (hasRange ? finiteRatio(value, lo[0], hi[0]) : index / (stops.length - 1)) * 100;

  if (interpolation !== 'logarithmic' || !hasRange) {
    const image = stops
      .map(
        ([value, color], index) =>
          `${color} ${compactGradientPercent(stopPercent(value, index))}%`,
      )
      .join(', ');
    return `linear-gradient(to right, ${image})`;
  }

  const image = [`${lo[1]} 0%`];
  for (let index = 1; index < stops.length; index += 1) {
    const lower = stops[index - 1]!;
    const upper = stops[index]!;
    if (upper[0] <= lower[0]) {
      image.push(`${upper[1]} ${compactGradientPercent(stopPercent(upper[0], index))}%`);
      continue;
    }
    for (let sample = 1; sample <= CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL; sample += 1) {
      const last = sample === CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL;
      const intervalProgress = last ? 1
        : Math.min(sample / CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL, sample * CHOROPLETH_LOG_HALF_DISTANCE / (upper[0] - lower[0]));
      const input = finiteInterpolate(lower[0], upper[0], intervalProgress);
      const position = finiteRatio(input, lo[0], hi[0]) * 100;
      if (last) {
        image.push(`${upper[1]} ${compactGradientPercent(position)}%`);
        continue;
      }
      const factor = Math.min(
        1,
        Math.max(0, choroplethLogInterpolationFactor(input, lower[0], upper[0])),
      );
      const lowerWeight = compactGradientPercent((1 - factor) * 100);
      const upperWeight = compactGradientPercent(factor * 100);
      image.push(
        `color-mix(in srgb, ${lower[1]} ${lowerWeight}%, ${upper[1]} ${upperWeight}%) ` +
          `${compactGradientPercent(position)}%`,
      );
    }
  }
  return `linear-gradient(to right, ${image.join(', ')})`;
}

/** The key `choroplethLegend` derives from the choropleth. */
export interface DerivedChoroplethLegend {
  readonly rows: readonly LyraMapLegendEntry[];
  readonly gradient: readonly (readonly [number, string])[];
  readonly interpolation: LyraMapChoroplethInterpolation;
  readonly ticks: readonly LyraMapLegendGradientTick[];
}

/** Neutral swatch for features without a value, the same token the layer paints with by default. */
const NO_DATA_SWATCH_COLOR = 'var(--lr-color-text-quiet)';

/** Bidi isolates: a numeric range keeps its authored order inside a right-to-left legend. */
const ISOLATE_START = '\u2066';

const ISOLATE_END = '\u2069';

function legendRow(color: string, label: string, pattern: LyraMapLegendPattern): LyraMapLegendEntry {
  return Object.freeze({ color, label, pattern });
}

export function buildDerivedChoroplethLegend(
  choropleth: CanonicalMapChoropleth,
  format: (value: number) => string,
  noDataLabel: string,
): DerivedChoroplethLegend {
  const rows: LyraMapLegendEntry[] = [];
  let gradient: readonly (readonly [number, string])[] = Object.freeze([]);
  let ticks: readonly LyraMapLegendGradientTick[] = EMPTY_LEGEND_GRADIENT_TICKS;
  const stops = choropleth.stops;
  const band = (text: string): string => `${ISOLATE_START}${text}${ISOLATE_END}`;
  if (choropleth.interpolation === 'step') {
    const base = choropleth.stepBaseColor;
    if (base && stops.length > 0) rows.push(legendRow(base, band(`< ${format(stops[0]![0])}`), 'solid'));
    if (base || stops.length > 1) {
      stops.forEach(([lower, color], index) => {
        const upper = stops[index + 1];
        const text = upper === undefined
          ? `\u2265 ${format(lower)}`
          : !base && index === 0 ? `< ${format(upper[0])}` : `${format(lower)} \u2013 ${format(upper[0])}`;
        rows.push(legendRow(color, band(text), 'solid'));
      });
    }
  } else if (stops.length >= 2) {
    // The derived bar reaches an inline `background-image`, so its colors pass the same CSS color
    // admission an authored `legendGradient` does; fewer than two survivors draw no bar.
    gradient = normalizeMapLegendGradient(stops);
    ticks = normalizeMapLegendGradientTicks(gradient.slice(1, -1).map(([value]) => value));
  }
  if (choropleth.noData) {
    rows.push(legendRow(
      choropleth.noData.color ?? NO_DATA_SWATCH_COLOR,
      choropleth.noData.label ?? noDataLabel,
      'diagonal',
    ));
  }
  return Object.freeze({ rows: Object.freeze(rows), gradient, interpolation: choropleth.interpolation, ticks });
}
