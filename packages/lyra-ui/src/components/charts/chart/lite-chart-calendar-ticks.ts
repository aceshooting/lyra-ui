import { getDateTimeFormat } from '../../../internal/intl-cache.js';

export type LyraChartTimeUnit = 'hour' | 'day' | 'month';

/** UTC calendar boundaries on an epoch-millisecond domain. */
export function calendarTicks(min: number, max: number, unit: LyraChartTimeUnit, limit: number, locale: string) {
  const first = new Date(min);
  const last = new Date(max);
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime()) || min > max) return [];
  const monthIndex = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();
  const duration = unit === 'hour' ? 3_600_000 : 86_400_000;
  let start = unit === 'month' ? monthIndex(first) : Math.ceil(min / duration);
  const end = unit === 'month' ? monthIndex(last) : Math.floor(max / duration);
  if (unit === 'month' && (first.getUTCDate() !== 1 || min % 86_400_000 !== 0)) start++;
  const stride = Math.max(1, Math.ceil((end - start + 1) / limit));
  const options: Intl.DateTimeFormatOptions = unit === 'hour' ? { hour: 'numeric', minute: '2-digit' }
    : unit === 'day' ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' };
  if (unit === 'hour' && Math.floor(min / 86_400_000) !== Math.floor(max / 86_400_000)) {
    options.month = 'short';
    options.day = 'numeric';
  }
  if (first.getUTCFullYear() !== last.getUTCFullYear()) options.year = 'numeric';
  const format = getDateTimeFormat(locale, { ...options, timeZone: 'UTC' });
  const ticks = [];
  for (let boundary = start; boundary <= end; boundary += stride) {
    const date = new Date(0);
    const value = unit === 'month' ? date.setUTCFullYear(Math.floor(boundary / 12), boundary - Math.floor(boundary / 12) * 12, 1)
      : boundary * duration;
    ticks.push({ value, label: format.format(value) });
  }
  return ticks;
}
