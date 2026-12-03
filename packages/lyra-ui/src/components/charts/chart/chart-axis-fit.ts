/**
 * Automatic axis fitting for `LyraChartSeries.fitAxes: false`. Chart.js fits every linear scale to
 * every visible dataset on it; a fitted curve, confidence band or reference marker that extends
 * past the observations therefore stretches the axes. A series opted out carries the private key
 * below, and the `afterDataLimits` hook refits each automatic linear scale from the remaining
 * visible datasets with Chart.js's own per-controller extents, so stacking and parsing still apply.
 */

/** Chart.js dataset key marking a series that automatic axis bounds ignore. */
export const CHART_FIT_AXES_KEY = 'lyraFitAxes';

interface FitMeta {
  readonly index: number;
  readonly controller: { getMinMax(scale: unknown, canStack: boolean): { min: number; max: number } };
}

interface FitScale {
  readonly type?: string;
  min: number;
  max: number;
  getUserBounds(): { min: number; max: number; minDefined: boolean; maxDefined: boolean };
  getMatchingVisibleMetas(): readonly FitMeta[];
  handleTickRangeOptions?(): void;
}

interface FitChart {
  readonly data: { readonly datasets: readonly object[] };
}

/** Whether a generated Chart.js dataset is excluded from automatic axis fitting. */
export function excludedFromAxisFit(dataset: object | undefined): boolean {
  return !!dataset && (dataset as Record<string, unknown>)[CHART_FIT_AXES_KEY] === false;
}

/**
 * `afterDataLimits`: refit an automatic linear scale without the visible datasets marked
 * `fitAxes: false`. A scale with only excluded datasets keeps Chart.js's full extent, so it never
 * collapses to an empty domain. Explicit `min`/`max` (including an active zoom) still win.
 * Returns whether excluded datasets were left out, so later limit hooks skip them too.
 */
export function fitChartScaleToIncludedDatasets(chart: FitChart, scale: FitScale): boolean {
  if (scale.type !== 'linear' || typeof scale.getMatchingVisibleMetas !== 'function') return false;
  const metas = scale.getMatchingVisibleMetas();
  const included = metas.filter(meta => !excludedFromAxisFit(chart.data.datasets[meta.index]));
  if (!included.length || included.length === metas.length) return false;
  const { min: userMin, max: userMax, minDefined, maxDefined } = scale.getUserBounds();
  if (minDefined && maxDefined) return false;
  let min = minDefined ? userMin : Number.POSITIVE_INFINITY;
  let max = maxDefined ? userMax : Number.NEGATIVE_INFINITY;
  for (const meta of included) {
    const range = meta.controller.getMinMax(scale, true);
    if (!minDefined && Number.isFinite(range.min)) min = Math.min(min, range.min);
    if (!maxDefined && Number.isFinite(range.max)) max = Math.max(max, range.max);
  }
  // Included datasets without one finite value leave Chart.js's full extent in place.
  if (!Number.isFinite(min) || !Number.isFinite(max)) return false;
  // Unlocked user bounds carry Chart.js's suggested limits (or infinities when absent).
  min = Math.min(min, userMin);
  max = Math.max(max, userMax);
  scale.min = maxDefined && min > max ? max : min;
  scale.max = minDefined && min > max ? min : max;
  // Reapply `beginAtZero` and the degenerate single-value spread on the narrowed extent.
  scale.handleTickRangeOptions?.();
  return true;
}
