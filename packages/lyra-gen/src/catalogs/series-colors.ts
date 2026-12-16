import type { JsonObject, JsonValue } from '../types.js';

/** @internal The closed colour vocabulary every chart role shares: the same names `variant` uses elsewhere. */
export const seriesVariants = Object.freeze(['neutral', 'brand', 'success', 'warning', 'danger'] as const);
type SeriesVariant = typeof seriesVariants[number];

/** @internal The theme token a variant paints with; never a raw colour. */
export const variantColor = (variant: SeriesVariant): string => `var(--lr-color-${variant})`;

const isObject = (value: JsonValue | undefined): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Chart types whose marks are slices, coloured per category instead of per series. */
const sliceTypes: ReadonlySet<JsonValue | undefined> = new Set(['pie', 'doughnut', 'polarArea']);

/**
 * Maps each dataset's `variant` to its series `color` (the theme token), leaving datasets without a
 * variant untouched; slice charts (`pie`, `doughnut`, `polarArea`) take their colours per category,
 * so a variant is dropped there. Returns the same props when no dataset names a variant.
 */
export function withDatasetColors(props: Readonly<Record<string, JsonValue>>): Readonly<Record<string, JsonValue>> {
  const datasets = props['datasets'];
  if (!Array.isArray(datasets) || !datasets.some(dataset => isObject(dataset) && dataset['variant'] !== undefined)) return props;
  const slices = sliceTypes.has(props['type']);
  return { ...props, datasets: datasets.map(dataset => {
    if (!isObject(dataset) || dataset['variant'] === undefined) return dataset;
    const { variant, ...rest } = dataset;
    return slices ? rest : { ...rest, color: variantColor(variant as SeriesVariant) };
  }) };
}

/** Whether any dataset names a `variant`, which the adapter turns into a series colour. */
export const usesDatasetVariant = (props: Readonly<Record<string, JsonValue>> | undefined): boolean => props !== undefined && withDatasetColors(props) !== props;

/** Whether a series-chart's props need its adapter at all (colours, gutter or label cap). */
export const adaptsSeries = (props: Readonly<Record<string, JsonValue>> | undefined): boolean => props !== undefined && (props['valueAxisGutter'] !== undefined || props['maxLabels'] !== undefined || usesDatasetVariant(props));

interface AxisScale { width: number }
type AxisOptions = { afterFit?: (scale: AxisScale) => void; ticks?: { autoSkip: true; maxTicksLimit: number } };

/** @internal
 * Host-owned `config` for the cartesian axes of a `series-chart`: a numeric `valueAxisGutter` is the
 * least width in CSS pixels of the value axis (so large tick labels keep their room), and a numeric
 * `maxLabels` caps how many category labels show, thinning them evenly instead of truncating. `'auto'`
 * keeps the chart's own automatic sizing. Radial and slice charts have no such axes and ignore both,
 * and a horizontal chart (`indexAxis` `y`) ignores the gutter, its value axis being horizontal.
 */
export function seriesAxisConfig(props: Readonly<Record<string, JsonValue>>): Readonly<Record<string, unknown>> | undefined {
  const gutter = props['valueAxisGutter'];
  const maxLabels = props['maxLabels'];
  if (typeof gutter !== 'number' && typeof maxLabels !== 'number') return undefined;
  const type = props['type'];
  if (type === 'pie' || type === 'doughnut' || type === 'polarArea' || type === 'radar') return undefined;
  // A horizontal chart's value axis runs along the bottom, where a width gutter has no meaning.
  const horizontal = props['indexAxis'] === 'y';
  const value: AxisOptions = typeof gutter === 'number' && !horizontal ? { afterFit: scale => { scale.width = Math.max(scale.width, gutter); } } : {};
  const category: AxisOptions = typeof maxLabels === 'number' ? { ticks: { autoSkip: true, maxTicksLimit: maxLabels } } : {};
  return { options: { scales: horizontal ? { y: category } : { x: category, y: value } } };
}

/** Host adapter for a role whose datasets take a `variant`: maps it to the series colour. */
export const datasetColorProperties = (props: Readonly<Record<string, JsonValue>>): Readonly<Record<string, unknown>> => withDatasetColors(props);

/** Host adapter for `series-chart`: dataset colours plus the axis `config` its gutter and label cap ask for. */
export function seriesChartProperties(props: Readonly<Record<string, JsonValue>>): Readonly<Record<string, unknown>> {
  const { valueAxisGutter: _gutter, maxLabels: _maxLabels, ...rest } = props;
  const config = seriesAxisConfig(props);
  return { ...withDatasetColors(rest), ...(config ? { config } : {}) };
}

/**
 * Host adapter for `tracker`: a category's `variant` becomes the theme colour token `lr-sequence-strip`
 * paints with. The raw `color` token strings remain accepted as a deprecated alias; `variant` wins
 * when both are set, and a category with neither is neutral.
 */
export function trackerProperties(props: Readonly<Record<string, JsonValue>>): Readonly<Record<string, unknown>> {
  const categories = props['categories'];
  if (!Array.isArray(categories)) return props;
  return { ...props, categories: categories.map(category => {
    if (!isObject(category)) return category;
    const { variant, ...rest } = category;
    return { ...rest, color: variant !== undefined ? variantColor(variant as SeriesVariant) : rest['color'] === LEGACY_NEUTRAL_QUIET ? NEUTRAL_QUIET : rest['color'] ?? variantColor('neutral') };
  }) };
}

/** The deprecated alias accepts a quiet neutral token the theme never defined; it paints the quiet neutral fill. */
const LEGACY_NEUTRAL_QUIET = 'var(--lr-color-neutral-quiet)';
const NEUTRAL_QUIET = 'var(--lr-color-neutral-fill-quiet)';

const usesTrackerVariant = (props: Readonly<Record<string, JsonValue>> | undefined): boolean => {
  const categories = props?.['categories'];
  // `variant` wins over `color` in the adapter, so any category naming a variant needs it.
  return Array.isArray(categories) && categories.some(category => !isObject(category) || category['variant'] !== undefined || category['color'] === undefined || category['color'] === LEGACY_NEUTRAL_QUIET);
};

/**
 * Adapters that only matter when a node uses their members, each with that test; a node without
 * them exports statically as written.
 */
export const optionalSeriesAdapters: ReadonlyMap<unknown, (props: Readonly<Record<string, JsonValue>> | undefined) => boolean> = new Map([
  [datasetColorProperties, usesDatasetVariant],
  [seriesChartProperties, adaptsSeries],
  [trackerProperties, usesTrackerVariant],
]);
