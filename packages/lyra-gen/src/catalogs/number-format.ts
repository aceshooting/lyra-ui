import type { JsonValue, LyraGenSchema } from '../types.js';
import { choice, count, object } from './shared.js';

export const numberFormatUnits = ['percent', 'second', 'minute', 'hour', 'day', 'week', 'month', 'year', 'millisecond', 'byte',
  'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'meter', 'kilometer', 'mile', 'kilogram', 'gram',
  'celsius', 'fahrenheit', 'liter'] as const;

export const numberFormat: LyraGenSchema = object({
  style: choice('decimal', 'currency', 'percent', 'unit'),
  currency: { type: 'string', minLength: 3, maxLength: 3 },
  unit: choice(...numberFormatUnits),
  unitDisplay: choice('short', 'long', 'narrow'),
  minimumFractionDigits: count(20),
  maximumFractionDigits: count(20),
  notation: choice('standard', 'compact'),
}, ['style']);

/** Convert validated JSON into a host-owned formatter in the generated view's locale. */
export function numberFormatProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  const options = format as Intl.NumberFormatOptions;
  if ((options.style === 'currency') !== (options.currency !== undefined) ||
      (options.style === 'unit') !== (options.unit !== undefined)) {
    throw new TypeError('Currency formats need a currency and unit formats a unit.');
  }
  const formatter = new Intl.NumberFormat(context?.locale ?? 'und', {
    ...options,
    ...(options.maximumFractionDigits === undefined ? {} : {
      maximumFractionDigits: Math.max(options.maximumFractionDigits, options.minimumFractionDigits ?? 0),
    }),
  });
  return { ...rest, valueFormatter: formatter.format };
}
