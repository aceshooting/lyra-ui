import { formatChartValue } from './chart-number-format.js';
import { getNumberFormat } from './intl-cache.js';
import { decimalPlaces, finiteNumber, finiteRange } from './numbers.js';

/** Formats a media position or duration in whole seconds, rounded down. */
export function formatMediaTime(seconds: number, locale: string): string {
  const total = Math.floor(finiteRange(seconds, 0, 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  const regular = getNumberFormat(locale, { maximumFractionDigits: 0, useGrouping: false });
  const padded = getNumberFormat(locale, {
    maximumFractionDigits: 0,
    minimumIntegerDigits: 2,
    useGrouping: false,
  });
  return hours > 0
    ? `${regular.format(hours)}:${padded.format(minutes)}:${padded.format(remaining)}`
    : `${regular.format(minutes)}:${padded.format(remaining)}`;
}

/** Formats a playback rate with two fraction digits, widening for slow rates below 0.01 so a
 *  distinct rate never reads as `0`. */
export function formatPlaybackRate(rate: number, locale: string): string {
  return formatChartValue(rate, locale, getNumberFormat(locale, { maximumFractionDigits: 2 }), 2);
}

/** The playback-rate choices with `current` inserted before the first faster rate when the list lacks
 *  it, so a native rate `<select>` never shows a preset for an off-list rate. The other rates keep
 *  their order. Returns `rates` unchanged when it already holds `current` or `current` is not a finite positive rate. */
export function withCurrentRate(rates: readonly number[], current: number): readonly number[] {
  if (!Number.isFinite(current) || current <= 0 || rates.includes(current)) return rates;
  const faster = rates.findIndex((rate) => rate > current);
  const at = faster < 0 ? rates.length : faster;
  return [...rates.slice(0, at), current, ...rates.slice(at)];
}

/** The decimal places of seconds a step needs to stay distinguishable, from 0 to 3. */
export function mediaTimeFractionDigits(step: number): number {
  const safe = finiteNumber(step, 1);
  return safe > 0 ? Math.min(3, decimalPlaces(safe)) : 0;
}

/** Formats a media position like {@link formatMediaTime} with `fractionDigits` (0 to 3) decimal
 *  places of seconds, truncated rather than rounded so the text never runs ahead of the value. */
export function formatMediaTimePrecise(seconds: number, locale: string, fractionDigits: number): string {
  const digits = Math.max(0, Math.min(3, Math.floor(finiteNumber(fractionDigits, 0))));
  if (digits === 0) return formatMediaTime(seconds, locale);
  const scale = 10 ** digits;
  const safe = finiteRange(seconds, 0, 0);
  let whole = Math.floor(safe);
  // The epsilon keeps a value such as 0.3 (0.29999...) on its own tenth.
  let frac = Math.floor((safe - whole) * scale + 1e-6);
  if (frac >= scale) {
    whole += 1;
    frac = 0;
  }
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remaining = (whole % 60) + frac / scale;
  const regular = getNumberFormat(locale, { maximumFractionDigits: 0, useGrouping: false });
  const padded = getNumberFormat(locale, { maximumFractionDigits: 0, minimumIntegerDigits: 2, useGrouping: false });
  const fractional = getNumberFormat(locale, {
    minimumIntegerDigits: 2,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  });
  return hours > 0
    ? `${regular.format(hours)}:${padded.format(minutes)}:${fractional.format(remaining)}`
    : `${regular.format(minutes)}:${fractional.format(remaining)}`;
}
