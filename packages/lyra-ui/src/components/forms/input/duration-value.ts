import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { normalizeLocaleDigits, stripBidiFormattingMarks } from '../../../internal/locale-date.js';

export type LyraDurationInputUnit = 'minutes' | 'seconds';
export type LyraDurationInputFormat = 'h:mm' | 'hh:mm:ss';

// Bounded like `intl-cache.ts`: a locale string is caller data, so the set of keys is open.
const SEPARATOR_CACHE_LIMIT = 64;
const separators = new Map<string, string>();

/** The locale's own hour-minute separator, memoized per locale. */
function separator(locale: string): string {
  const cached = separators.get(locale);
  if (cached !== undefined) return cached;
  const parts = getDateTimeFormat(locale, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
  }).formatToParts(0);
  const hour = parts.findIndex(part => part.type === 'hour');
  const minute = parts.findIndex(part => part.type === 'minute');
  const text = stripBidiFormattingMarks(parts.slice(hour + 1, minute).map(part => part.value).join('')) || ':';
  if (separators.size >= SEPARATOR_CACHE_LIMIT) separators.delete(separators.keys().next().value!);
  separators.set(locale, text);
  return text;
}

/** Whole hours, hours and minutes, or an exact seconds field. Hours never wrap at midnight. */
export function parseDurationDraft(text: string, unit: LyraDurationInputUnit, format: LyraDurationInputFormat, locale: string): number | null {
  if (text.length > 128) return null;
  const normalized = normalizeLocaleDigits(text.trim(), locale).split(separator(locale)).join(':');
  const match = /^(\d+)(?::([0-5]\d)(?::([0-5]\d))?)?$/.exec(normalized);
  if (!match || (format === 'hh:mm:ss' && match[2] !== undefined && match[3] === undefined)) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  if (!Number.isSafeInteger(seconds)) return null;
  const value = seconds / (unit === 'seconds' ? 1 : 60);
  // A minute amount near the safe-integer ceiling can round back to an unsafe second count.
  return durationWholeSeconds(value, unit) === seconds ? value : null;
}

/** Rounding error tolerated between an amount and the whole number it stands for. */
const TOLERANCE = 1e-8;

/** The whole, safe-integer seconds an amount in `unit` represents, or `null` for a fraction of a second. */
export function durationWholeSeconds(value: number, unit: LyraDurationInputUnit): number | null {
  const seconds = value * (unit === 'seconds' ? 1 : 60);
  const whole = Math.round(seconds);
  if (!Number.isSafeInteger(whole)) return null;
  // A large minute amount carries more than the tolerance from the division by 60, so it counts as
  // whole when it is the exact amount those seconds convert to.
  return Math.abs(seconds - whole) <= TOLERANCE || (unit === 'minutes' && value === whole / 60) ? whole : null;
}

/** Whether `value` lies a whole number of `step`s from `min`; a positive `step`, all in `unit`. */
export function durationMatchesStep(value: number, min: number, step: number, unit: LyraDurationInputUnit): boolean {
  const [valueSeconds, minSeconds, stepSeconds] = [value, min, step].map(amount => durationWholeSeconds(amount, unit));
  // Whole seconds divide exactly at any magnitude.
  if (valueSeconds != null && minSeconds != null && stepSeconds) return (valueSeconds - minSeconds) % stepSeconds === 0;
  const steps = (value - min) / step;
  // The subtraction, the division and a decimal step each round, so the error grows with the
  // ratio. Past a quarter step it can no longer tell a match from a mismatch, which is reported.
  const tolerance = TOLERANCE + Math.abs(steps) * Number.EPSILON * 2;
  return tolerance < 0.25 && Math.abs(steps - Math.round(steps)) <= tolerance;
}

export function formatDurationDraft(value: number | null, unit: LyraDurationInputUnit, format: LyraDurationInputFormat, locale: string): string {
  if (value === null) return '';
  // `+ 0` turns a negative zero into zero, which would otherwise format as `-0`.
  const seconds = Math.round(value * (unit === 'seconds' ? 1 : 60)) + 0;
  if (!Number.isSafeInteger(seconds) || seconds < 0) return '';
  const padded = getNumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 2 });
  const hourFormat = format === 'hh:mm:ss' ? padded : getNumberFormat(locale, { useGrouping: false });
  const fields = [hourFormat.format(Math.floor(seconds / 3600)), padded.format(Math.floor(seconds / 60) % 60)];
  if (format === 'hh:mm:ss' || seconds % 60) fields.push(padded.format(seconds % 60));
  // A separator that is a word (`fr-CA` writes `1 h 30`) names the hour field, so a third field
  // takes the colon every locale's parser also accepts instead of repeating it.
  const between = separator(locale);
  return fields.join(fields.length > 2 && /\p{L}/u.test(between) ? ':' : between);
}
