import { unicodeDigitValue } from '../../../internal/unicode-digits.js';
import { getNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import {
  localeTimePattern,
  parseTimeValue,
  to24Hour,
  type TimeHourFormat,
} from './time-input-shared.js';
import type { TimeDayPeriod, TimeSegmentName } from './time-picker-grid.js';

export interface TimeDraft {
  hour: number | null;
  minute: number | null;
  second: number | null;
  dayPeriod: TimeDayPeriod | null;
}

export const blankTimeDraft = (): TimeDraft => ({
  hour: null,
  minute: null,
  second: null,
  dayPeriod: null,
});

export const padTimeSegment = (value: number): string => String(value).padStart(2, '0');

export function timeNumberFormatter(
  locale: string,
  minimumIntegerDigits: number,
): (value: number) => string {
  try {
    const formatter = getNumberFormat(locale, {
      minimumIntegerDigits,
      useGrouping: false,
    });
    return (value) => formatter.format(value);
  } catch {
    return (value) => String(value).padStart(minimumIntegerDigits, '0');
  }
}

function buildLocaleDigitMap(locale: string): Map<string, string> {
  const digits = new Map<string, string>();
  try {
    const formatter = getNumberFormat(locale, { useGrouping: false });
    for (let value = 0; value <= 9; value += 1) {
      const integer = formatter.formatToParts(value)
        .find((part) => part.type === 'integer')?.value;
      if (integer !== undefined && !digits.has(integer)) digits.set(integer, String(value));
    }
  } catch {
    // ASCII remains accepted when an Intl implementation rejects the requested locale.
  }
  return digits;
}

/** Reads typed digits, decimal digits of any script and the single-key digit glyphs of the locale,
 *  and collects up to two of them for one segment. */
export class TypedDigitReader {
  private locale?: string;
  private digits: ReadonlyMap<string, string> = new Map();
  private segment?: TimeSegmentName;
  private buffer = '';

  /** Whether digits were typed that a further digit or a move could still change. */
  get pending(): boolean {
    return this.buffer !== '' || this.segment !== undefined;
  }

  /** The digits typed into this segment so far, or an empty text. */
  typedInto(name: TimeSegmentName): string {
    return this.segment === name ? this.buffer : '';
  }

  reset(): void {
    this.buffer = '';
    this.segment = undefined;
  }

  /** Adds a digit to a segment: `value` is set once it is within the bounds, and `complete` when no
   *  further digit fits. A digit that does not fit after the one before starts again. */
  accept(name: TimeSegmentName, digit: string, bounds: { min: number; max: number }): { value?: number; complete: boolean } {
    let text = `${this.typedInto(name)}${digit}`.slice(-2);
    let value = Number(text);
    if (value > bounds.max || (text.length === 2 && value < bounds.min)) {
      text = digit;
      value = Number(digit);
    }
    this.segment = name;
    this.buffer = text;
    const complete = text.length === 2 || value * 10 > bounds.max;
    return value >= bounds.min && value <= bounds.max ? { value, complete } : { complete };
  }

  /** The ASCII digit that `key` types, if any. */
  read(key: string, locale: string): string | undefined {
    if (/^[0-9]$/.test(key)) return key;
    if (this.locale !== locale) {
      this.digits = buildLocaleDigitMap(locale);
      this.locale = locale;
    }
    // An empty map means that the locale has no formatter: its segments show ASCII digits only.
    const value = this.digits.size ? unicodeDigitValue(key) : undefined;
    return this.digits.get(key) ?? (value === undefined ? undefined : String(value));
  }
}

export function formatTimeConstraintDisplay(
  value: string,
  locale: string,
  hourFormat: TimeHourFormat,
  usesTwelveHour: boolean,
  labels: Record<TimeDayPeriod, string>,
): string {
  const parsed = parseTimeValue(value)!;
  const includeSeconds = parsed.precision !== 'minute';
  const format1 = timeNumberFormatter(locale, 1);
  const format2 = timeNumberFormatter(locale, 2);
  return localeTimePattern(locale, hourFormat, includeSeconds)
    .map((part) => {
      if (part.type === 'literal') return part.value;
      if (part.type === 'hour') {
        const hour = usesTwelveHour ? parsed.hour % 12 || 12 : parsed.hour;
        return (usesTwelveHour ? format1 : format2)(hour);
      }
      if (part.type === 'minute') return format2(parsed.minute);
      if (part.type === 'second') return format2(parsed.second);
      return parsed.hour >= 12 ? labels.pm : labels.am;
    })
    .join('');
}

export function segmentNumericValueFor(
  draft: TimeDraft,
  name: TimeSegmentName,
  usesTwelveHour: boolean,
): number | null {
  if (name === 'hour') {
    if (draft.hour === null) return null;
    return usesTwelveHour ? draft.hour % 12 || 12 : draft.hour;
  }
  if (name === 'minute') return draft.minute;
  if (name === 'second') return draft.second;
  return draft.dayPeriod === 'am' ? 0 : draft.dayPeriod === 'pm' ? 1 : null;
}

export function segmentBoundsFor(
  name: TimeSegmentName,
  usesTwelveHour: boolean,
): { min: number; max: number } {
  if (name === 'hour') return usesTwelveHour ? { min: 1, max: 12 } : { min: 0, max: 23 };
  if (name === 'dayPeriod') return { min: 0, max: 1 };
  return { min: 0, max: 59 };
}

export function applyDraftSegmentValue(
  draft: TimeDraft,
  name: TimeSegmentName,
  value: number | TimeDayPeriod | null,
  usesTwelveHour: boolean,
): void {
  if (name === 'hour') {
    if (value === null) {
      draft.hour = null;
      if (!usesTwelveHour) draft.dayPeriod = null;
    } else {
      const numeric = Number(value);
      if (usesTwelveHour) {
        draft.hour = to24Hour(numeric, draft.dayPeriod ?? 'am');
      } else {
        draft.hour = numeric;
        // Keep the hidden period in step with a 24-hour edit, so a later switch to a 12-hour
        // pattern displays the same time.
        draft.dayPeriod = numeric >= 12 ? 'pm' : 'am';
      }
    }
  } else if (name === 'dayPeriod') {
    const period = value === 'pm' ? 'pm' : value === 'am' ? 'am' : null;
    if (period && draft.hour !== null) {
      const displayHour = draft.hour % 12 || 12;
      draft.hour = to24Hour(displayHour, period);
    }
    draft.dayPeriod = period;
  } else {
    draft[name] = value === null ? null : Number(value);
  }
}

export function nextSteppedSegmentValue(
  draft: TimeDraft,
  name: TimeSegmentName,
  delta: -1 | 1,
  usesTwelveHour: boolean,
): number | TimeDayPeriod {
  const bounds = segmentBoundsFor(name, usesTwelveHour);
  const current = segmentNumericValueFor(draft, name, usesTwelveHour);
  const next = current === null
    ? bounds.min
    : ((current - bounds.min + delta + (bounds.max - bounds.min + 1)) % (bounds.max - bounds.min + 1)) + bounds.min;
  return name === 'dayPeriod' ? (next === 0 ? 'am' : 'pm') : next;
}

/** The period a typed character selects: Latin `a`/`p` always, plus the first letter of the
 *  displayed localized labels (unless both labels share it, which would be ambiguous). */
export function dayPeriodForTypedKey(
  key: string,
  locale: string,
  labels: Record<TimeDayPeriod, string>,
): TimeDayPeriod | undefined {
  if (key.length === 0 || key.length > 4) return undefined;
  const intlLocale = resolveIntlLocale(locale);
  const typed = key.toLocaleLowerCase(intlLocale);
  if (typed === 'a') return 'am';
  if (typed === 'p') return 'pm';
  const first = (label: string): string | undefined => Array.from(label)[0]?.toLocaleLowerCase(intlLocale);
  const amKey = first(labels.am);
  const pmKey = first(labels.pm);
  if (!amKey || !pmKey || amKey === pmKey) return undefined;
  if (typed === amKey) return 'am';
  return typed === pmKey ? 'pm' : undefined;
}

/** The last rendered segment that starts at or before this place, else the first one. */
export function segmentAt(root: ParentNode, clientX: number): HTMLElement | undefined {
  const [first, ...later] = root.querySelectorAll<HTMLElement>('[part="segment"]');
  return later.reverse().find((segment) => segment.getBoundingClientRect().left <= clientX) ?? first;
}
