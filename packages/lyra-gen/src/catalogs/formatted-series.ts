import type { JsonValue } from '../types.js';
import { liteChartFormatProperties, numberFormatProperties } from './number-format.js';
import { adaptsSeries, seriesChartProperties, usesDatasetVariant, withDatasetColors } from './series-colors.js';

type Context = { readonly locale: string } | undefined;
type Props = Readonly<Record<string, JsonValue>>;

/** Dataset variant colours, then the shared number format as the element's `valueFormatter`. */
export const formattedDatasetProperties = (props: Props, context?: Context): Readonly<Record<string, unknown>> => numberFormatProperties(withDatasetColors(props), context);

/** `horizontal-bar`: dataset colours and the shared number format on a bar chart laid out along `y`. */
export const formattedHorizontalProperties = (props: Props, context?: Context): Readonly<Record<string, unknown>> => ({ ...formattedDatasetProperties(props, context), indexAxis: 'y' });

/** `chart` (`lr-lite-chart`): dataset colours, then the shared number format as its context formatter. */
export const formattedLiteChartProperties = (props: Props, context?: Context): Readonly<Record<string, unknown>> => liteChartFormatProperties(withDatasetColors(props), context);

/** `series-chart`: dataset colours and axis `config`, plus the shared number format as its `valueFormatter`. */
export function formattedSeriesChartProperties(props: Props, context?: Context): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  const series = seriesChartProperties(rest);
  return format === undefined ? series : { ...series, ...numberFormatProperties({ format }, context) };
}

/**
 * Composite adapters, each with the test of whether a node uses its series members. Static export
 * treats them as number-format adapters for `format` and as optional series adapters otherwise.
 */
export const formattedSeriesAdapters: ReadonlyMap<unknown, (props: Props | undefined) => boolean> = new Map<unknown, (props: Props | undefined) => boolean>([
  [formattedDatasetProperties, usesDatasetVariant],
  [formattedHorizontalProperties, () => true],
  [formattedLiteChartProperties, usesDatasetVariant],
  [formattedSeriesChartProperties, adaptsSeries],
]);
