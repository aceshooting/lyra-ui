import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { normalizeLocaleDigits, stripBidiFormattingMarks } from '../../../internal/locale-date.js';

export type LyraDurationInputUnit = 'minutes' | 'seconds';
export type LyraDurationInputFormat = 'h:mm' | 'hh:mm:ss';

function separator(locale: string): string {
  const parts = getDateTimeFormat(locale, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
  }).formatToParts(0);
  const hour = parts.findIndex(part => part.type === 'hour');
  const minute = parts.findIndex(part => part.type === 'minute');
  return stripBidiFormattingMarks(parts.slice(hour + 1, minute).map(part => part.value).join('')) || ':';
}

/** Whole hours, hours and minutes, or an exact seconds field. Hours never wrap at midnight. */
export function parseDurationDraft(text: string, unit: LyraDurationInputUnit, format: LyraDurationInputFormat, locale: string): number | null {
  if (text.length > 128) return null;
  const normalized = normalizeLocaleDigits(text.trim(), locale).split(separator(locale)).join(':');
  const match = /^(\d+)(?::([0-5]\d)(?::([0-5]\d))?)?$/.exec(normalized);
  if (!match || (format === 'hh:mm:ss' && match[2] !== undefined && match[3] === undefined)) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return Number.isSafeInteger(seconds) ? seconds / (unit === 'seconds' ? 1 : 60) : null;
}

export function formatDurationDraft(value: number | null, unit: LyraDurationInputUnit, format: LyraDurationInputFormat, locale: string): string {
  if (value === null) return '';
  const seconds = Math.round(value * (unit === 'seconds' ? 1 : 60));
  if (!Number.isSafeInteger(seconds) || seconds < 0) return '';
  const padded = getNumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 2 });
  const hourFormat = format === 'hh:mm:ss' ? padded : getNumberFormat(locale, { useGrouping: false });
  const fields = [hourFormat.format(Math.floor(seconds / 3600)), padded.format(Math.floor(seconds / 60) % 60)];
  if (format === 'hh:mm:ss' || seconds % 60) fields.push(padded.format(seconds % 60));
  return fields.join(separator(locale));
}
