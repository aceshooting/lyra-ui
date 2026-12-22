import { html, nothing, type TemplateResult } from 'lit';
import { callerFormattedText } from '../../internal/caller-format.js';
import { readDateEpochMs } from '../../internal/dom-guards.js';
import { formatTimeOfDay } from '../../internal/intl-cache.js';

/** Timestamp input shared by Lyra's original conversation surfaces. */
export type LyraTimestamp = Date | string | number;

/** Normalizes a supported timestamp through ECMAScript's Date/TimeClip domain. */
export function normalizeLyraTimestamp(value: LyraTimestamp | undefined): Date | undefined {
  if (value === undefined) return undefined;
  try {
    const epoch =
      typeof value === 'object'
        ? readDateEpochMs(value)
        : new Date(value).getTime();
    if (epoch === undefined || !Number.isFinite(epoch)) return undefined;
    const date = new Date(epoch);
    return Number.isNaN(date.getTime()) ? undefined : date;
  } catch {
    return undefined;
  }
}

/** `<time part="timestamp">` with the caller's `format`, else `fallback` (hour and minute). */
export function renderTimestamp(
  date: Date | undefined,
  locale: string,
  format: ((date: Date) => string) | undefined,
  fallback: (date: Date, locale: string) => string = formatTimeOfDay,
): TemplateResult | typeof nothing {
  return date
    ? html`<time part="timestamp" datetime=${date.toISOString()}>${callerFormattedText(format, [date], () => fallback(date, locale))}</time>`
    : nothing;
}
