import { getDurationFormat, getListFormat, getNumberFormat } from './intl-cache.js';
import { resolveActiveOrExplicitLocale } from './localization-runtime-core.js';
import { finiteRange } from './numbers.js';
import type { LyraFormatDisplay } from './bytes.js';

const UNITS = ['day', 'hour', 'minute', 'second'] as const;
const UNIT_SECONDS = { day: 86400, hour: 3600, minute: 60, second: 1 };

export type LyraDurationUnit = (typeof UNITS)[number];

export interface LyraFormatDurationOptions {
  /** Width of localized unit names. Defaults to short. */
  readonly style?: LyraFormatDisplay | undefined;
  /** Largest unit to display. Defaults to day. */
  readonly largestUnit?: LyraDurationUnit | undefined;
  /** Smallest unit to display. Defaults to second. */
  readonly smallestUnit?: LyraDurationUnit | undefined;
  /** Maximum nonzero units to display. Defaults to four. */
  readonly maxUnits?: number | undefined;
}

/** Formats elapsed seconds with localized units. Fractions and omitted units truncate toward zero.
 * Non-finite input returns undefined. */
export function formatDuration(
  seconds: number,
  locale?: string,
  options: LyraFormatDurationOptions = {},
): string | undefined {
  if (!Number.isFinite(seconds)) return undefined;
  const magnitude = Math.floor(Math.abs(seconds));
  const sign = seconds < 0 ? -1 : 1;
  const largest = options.largestUnit === undefined ? 0 : Math.max(0, UNITS.indexOf(options.largestUnit));
  const smallestIndex = options.smallestUnit === undefined ? -1 : UNITS.indexOf(options.smallestUnit);
  const smallest = smallestIndex < 0 ? UNITS.length - 1 : Math.max(largest, smallestIndex);
  const maxUnits = Math.trunc(finiteRange(options.maxUnits ?? UNITS.length, UNITS.length, 1, UNITS.length));
  const fields = { days: 0, hours: 0, minutes: 0, seconds: 0 };
  const amounts: { unit: LyraDurationUnit; amount: number }[] = [];
  let remaining = magnitude;
  for (const unit of UNITS.slice(largest, smallest + 1)) {
    const scale = UNIT_SECONDS[unit];
    const amount = Math.floor(remaining / scale);
    remaining %= scale;
    if (amount === 0) continue;
    fields[`${unit}s`] = sign * amount;
    amounts.push({ unit, amount });
    if (amounts.length === maxUnits) break;
  }

  const language = resolveActiveOrExplicitLocale(locale);
  const style = options.style === 'long' || options.style === 'narrow' ? options.style : 'short';
  // Native duration records reject a total magnitude of 2**53 seconds or greater.
  const formatter = getDurationFormat(language, style);
  if (formatter && amounts.length && Number.isSafeInteger(magnitude)) return formatter.format(fields);
  if (!amounts.length) amounts.push({ unit: UNITS[smallest]!, amount: 0 });
  const parts = amounts.map(({ unit, amount }, index) =>
    getNumberFormat(language, { style: 'unit', unit, unitDisplay: style })
      .format(index === 0 && amount > 0 ? sign * amount : amount));
  return getListFormat(language, { type: 'unit', style }).format(parts);
}
