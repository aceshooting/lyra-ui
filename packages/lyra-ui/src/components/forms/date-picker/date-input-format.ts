import type { ComplexAttributeConverter } from 'lit';
import { isValidIsoDate } from '../../../internal/calendar-date.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { localeDateOrder, normalizeLocaleDigits } from '../../../internal/locale-date.js';
import type { LyraAppearance } from '../../../internal/variants.js';
import {
  dateTimeFormat,
  formatISO,
  localDate,
  normalizeCalendarMonths,
  normalizeWeekdayFormat,
  parseISO,
  resolveFirstDayOfWeek,
  type WeekdayFormat,
} from './calendar-core.js';
import {
  dateFromFields,
  localeDatePatterns,
  localeLowerCase,
  matchDatePattern,
  type DateField,
  type DateFields,
} from './date-input-patterns.js';
import { inclusiveDayCount } from './date-picker-disabled-dates.js';
import {
  parseCoarsePeriod,
  selectionWeekEnd,
  selectionWeekStart,
  type LyraDateFirstDayOfWeek,
  type LyraDatePickerGranularity,
} from './date-selection-period.js';
import type { LyraDatePickerPageBy } from './date-picker.class.js';

export type LyraDateInputFormat = 'auto' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD/MM/YYYY';

export type LyraDateInputPlacement =
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'right'
  | 'right-start'
  | 'right-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end';

export const DATE_INPUT_APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined',
);

export const DATE_INPUT_FORMAT = literalSetConverter<LyraDateInputFormat>(
  ['auto', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'],
  'auto',
);

export const monthsConverter: ComplexAttributeConverter<1 | 2> = {
  fromAttribute: normalizeCalendarMonths,
  toAttribute: normalizeCalendarMonths,
};

export const weekdayFormatConverter: ComplexAttributeConverter<WeekdayFormat> = {
  fromAttribute: normalizeWeekdayFormat,
  toAttribute: normalizeWeekdayFormat,
};

const PLACEMENTS: ReadonlySet<string> = new Set([
  'top',
  'top-start',
  'top-end',
  'right',
  'right-start',
  'right-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
]);

export function normalizeDateInputPlacement(value: unknown): LyraDateInputPlacement {
  return typeof value === 'string' && PLACEMENTS.has(value)
    ? (value as LyraDateInputPlacement)
    : 'bottom-start';
}

export const placementConverter: ComplexAttributeConverter<LyraDateInputPlacement> = {
  fromAttribute: normalizeDateInputPlacement,
  toAttribute: normalizeDateInputPlacement,
};

export function normalizeDateInputPageBy(value: unknown): LyraDatePickerPageBy {
  return value === 'single' ? 'single' : 'months';
}

export const pageByConverter: ComplexAttributeConverter<LyraDatePickerPageBy> = {
  fromAttribute: normalizeDateInputPageBy,
  toAttribute: normalizeDateInputPageBy,
};

export function parseStrictISO(value: string): Date | null {
  return isValidIsoDate(value) ? parseISO(value) : null;
}

function hasForeignLetters(text: string, letters: string, locale: string): boolean {
  return (text.match(/\p{L}/gu) ?? []).some(
    (letter) => !letters.includes(localeLowerCase(letter, locale)),
  );
}

/** Normalizes the locale digits and bidi marks the component itself can render before parsing. */
function normalizeLocalizedDateText(raw: string, locale: string): string {
  return normalizeLocaleDigits(raw, locale).trim();
}

export interface DateInputFormatContext {
  readonly granularity: LyraDatePickerGranularity;
  readonly rangeMode: boolean;
  readonly allowOpenRange: boolean;
  readonly dateFormat: LyraDateInputFormat;
  readonly firstDayOfWeek: LyraDateFirstDayOfWeek;
  readonly effectiveLocale: string;
  readonly formatLocaleNumber: (value: number, options: Intl.NumberFormatOptions) => string;
}

export function isCoarseGranularity(granularity: LyraDatePickerGranularity): boolean {
  return granularity === 'month' || granularity === 'year';
}

export function periodAnchorSource(
  source: string,
  rangeMode: boolean,
  granularity: LyraDatePickerGranularity,
): string {
  const coarse = /^\d{4}(?:-\d{2})?$/.test(source) ? parseCoarsePeriod(source) : null;
  if (coarse) return formatISO(coarse);
  if (!rangeMode && granularity !== 'week' && source.includes('/')) {
    return source.slice(0, source.indexOf('/'));
  }
  return source;
}

export function rebaseWeekSourceValue(source: string, previousFirstDay: number): string {
  return source.split('/').map((part) => {
    const date = parseISO(part);
    if (!date) return part;
    const start = selectionWeekStart(date, previousFirstDay);
    const days = inclusiveDayCount(start, selectionWeekEnd(date, previousFirstDay));
    const anchor = localDate(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + Math.floor((days - 1) / 2),
    );
    return formatISO(anchor) || part;
  }).join('/');
}

export function normalizeDateInputValue(value: string, ctx: DateInputFormatContext): string {
  if (value === '') return '';
  if (isCoarseGranularity(ctx.granularity)) {
    const width = ctx.granularity === 'year' ? 4 : 7;
    const date = parseStrictISO(value) ?? (value.length === width ? parseCoarsePeriod(value) : null);
    return date ? formatISO(date).slice(0, width) : '';
  }
  const parts = value.split('/');
  if (parts.length !== 1 && parts.length !== 2) return '';
  if (ctx.rangeMode && ctx.granularity === 'day' && ctx.allowOpenRange && parts.length === 2) {
    const [a = '', b = ''] = parts;
    if (a === '' && b === '') return '';
    if (a !== '' && b === '') return parseStrictISO(a) ? `${a}/` : '';
    if (a === '' && b !== '') return parseStrictISO(b) ? `/${b}` : '';
  }
  const dates = parts.map((part) => parseStrictISO(part));
  if (dates.some((date) => date === null)) return '';
  if (ctx.granularity === 'week') {
    const firstDay = resolveFirstDayOfWeek(ctx.firstDayOfWeek, ctx.effectiveLocale);
    const [first, last] = (dates as Date[]).sort((left, right) => left.getTime() - right.getTime());
    const start = formatISO(selectionWeekStart(first!, firstDay));
    if (!last && ctx.rangeMode) return start;
    return `${start}/${formatISO(selectionWeekEnd(ctx.rangeMode && last ? last : first!, firstDay))}`;
  }
  if (parts.length === 2 && dates[0]! > dates[1]!) return `${parts[1]}/${parts[0]}`;
  return value;
}

export function isIncompleteRangeValue(value: string, rangeMode: boolean): boolean {
  return rangeMode && value !== '' && !value.includes('/');
}

export function extractDateInputDates(
  value: string,
  ctx: Pick<DateInputFormatContext, 'granularity' | 'rangeMode' | 'allowOpenRange'>,
  parseDate: (text: string) => Date | null = parseStrictISO,
): Date[] | null {
  const parts = value.split('/');
  if (isCoarseGranularity(ctx.granularity)) {
    const start = parseCoarsePeriod(value);
    return start ? [start] : null;
  }
  if (ctx.rangeMode && ctx.granularity === 'day' && ctx.allowOpenRange && parts.length === 2) {
    const [a = '', b = ''] = parts;
    if (a !== '' && b === '') {
      const from = parseDate(a);
      return from ? [from] : null;
    }
    if (a === '' && b !== '') {
      const to = parseDate(b);
      return to ? [to] : null;
    }
  }
  const expectedParts = (ctx.rangeMode || ctx.granularity === 'week') && parts.length === 2 ? 2 : 1;
  if (parts.length !== expectedParts) return null;
  const dates = parts.map((part) => parseDate(part));
  return dates.some((date) => date === null) ? null : (dates as Date[]);
}

export function formatDisplayDate(
  date: Date,
  dateFormat: LyraDateInputFormat,
  effectiveLocale: string,
  formatLocaleNumber: (value: number, options: Intl.NumberFormatOptions) => string,
): string {
  if (dateFormat !== 'auto') {
    const twoDigits = { minimumIntegerDigits: 2, useGrouping: false };
    const day = formatLocaleNumber(date.getDate(), twoDigits);
    const month = formatLocaleNumber(date.getMonth() + 1, twoDigits);
    const year = formatLocaleNumber(date.getFullYear(), {
      minimumIntegerDigits: 4,
      useGrouping: false,
    });
    if (dateFormat === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
    return dateFormat === 'MM/DD/YYYY' ? `${month}/${day}/${year}` : `${day}/${month}/${year}`;
  }
  return dateTimeFormat(effectiveLocale, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).format(date);
}

export function entryDatePlaceholder(
  placeholder: string,
  granularity: LyraDatePickerGranularity,
  dateFormat: LyraDateInputFormat,
  rangeMode: boolean,
): string {
  if (placeholder) return placeholder;
  if (granularity === 'month') return 'YYYY-MM';
  if (granularity === 'year') return 'YYYY';
  if (dateFormat === 'auto') return '';
  return rangeMode ? `${dateFormat} – ${dateFormat}` : dateFormat;
}

export function formatDateInputDisplayText(value: string, ctx: DateInputFormatContext): string {
  if (isCoarseGranularity(ctx.granularity)) {
    const date = parseCoarsePeriod(value);
    if (!date) return '';
    const year = ctx.formatLocaleNumber(date.getFullYear(), {
      minimumIntegerDigits: 4,
      useGrouping: false,
    });
    if (ctx.granularity === 'year') return year;
    return `${year}-${ctx.formatLocaleNumber(date.getMonth() + 1, { minimumIntegerDigits: 2, useGrouping: false })}`;
  }
  const parts = value.split('/');
  const from = parseISO(parts[0]!);
  const to = parseISO(parts[1] ?? '');
  if (ctx.rangeMode && ctx.allowOpenRange && parts.length === 2) {
    if (from && !to && parts[1] === '') {
      return `${formatDisplayDate(from, ctx.dateFormat, ctx.effectiveLocale, ctx.formatLocaleNumber)} –`;
    }
    if (!from && to && parts[0] === '') {
      return `– ${formatDisplayDate(to, ctx.dateFormat, ctx.effectiveLocale, ctx.formatLocaleNumber)}`;
    }
  }
  if (!from) return '';
  if ((!ctx.rangeMode && ctx.granularity !== 'week') || !to) {
    return formatDisplayDate(from, ctx.dateFormat, ctx.effectiveLocale, ctx.formatLocaleNumber);
  }
  if (ctx.dateFormat === 'auto') {
    const formatter = dateTimeFormat(ctx.effectiveLocale, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    try {
      return formatter.formatRange(from, to);
    } catch {
      // Use the full dates when a locale range formatter is unavailable.
    }
  }
  const start = formatDisplayDate(from, ctx.dateFormat, ctx.effectiveLocale, ctx.formatLocaleNumber);
  const end = formatDisplayDate(to, ctx.dateFormat, ctx.effectiveLocale, ctx.formatLocaleNumber);
  return `${start} – ${end}`;
}

function numericDate(groups: readonly string[], locale: string): Date | null {
  if (groups.length !== 3) return null;
  const order: DateField[] =
    groups[0]!.length === 4
      ? ['year', 'month', 'day']
      : localeDateOrder(locale, 'gregory');
  const fields: DateFields = {};
  order.forEach((type, index) => {
    fields[type] = groups[index];
  });
  return dateFromFields(fields);
}

// Times and zones as they are written after a date. A range may continue with its second date without
// a space, so whatever can still be the start of a date is not read as a fraction or an offset.
const NOT_A_DATE = '(?![-/.]\\d{1,2}[-/.]\\d(?!\\d{3}[-/.]\\d{1,2}[-/.]\\d))';
const ZONE_WORD = '(?:Z|UTC?|GMT|[ECMP][SD]T)(?![\\p{L}\\d])';
const HALF_DAY = '[ap]\\.?m(?!\\p{L})\\.?';
const OFFSET_HOUR = '[+-](?:0\\d|1[0-4])';
const HOUR_END = `(?![\\d:])${NOT_A_DATE}(?!\\s*\\p{L}|\\s\\d{1,2}(?!\\d))`;
const OFFSET = `(?:\\s*${OFFSET_HOUR}(?::[0-5]\\d(?!\\d)|[0-5]\\d(?!\\d)${NOT_A_DATE})|${OFFSET_HOUR}${HOUR_END})`;
const NAMED_ZONE = `${ZONE_WORD}(?:${OFFSET}|[+-]\\d${HOUR_END})?`;
const ZONE = `(?:\\s*${NAMED_ZONE}|${OFFSET})`;
const FRACTION = `[.,](?:\\d{3}|\\d{5,}|(?:\\d{1,2}|\\d{4})(?!\\d)${NOT_A_DATE})(?!\\d)(?!\\.?\\s*(?!${ZONE_WORD}|${HALF_DAY})\\p{L})`;
const ISO_TIME = new RegExp(
  `(?<!\\d)(\\d{4}([-/])\\d{2}\\2\\d{2})T\\d{1,2}(?::?\\d{2}(?::?\\d{2}(?:${FRACTION})?)?)?${ZONE}?`, 'giu',
);
const CLOCK_OR_ZONE = new RegExp(
  `\\s*(?:(?<!\\d)\\d{1,2}:\\d{2}(?::\\d{2}(?:${FRACTION})?)?(?:\\s*${HALF_DAY})?${ZONE}?|(?<![\\p{L}\\d])${NAMED_ZONE})`, 'giu',
);

/** The text without clock times and zones: a timestamp names the calendar day it is written with,
 * and neither its time nor its zone may move that day or be read as one of its numbers. */
function calendarDayText(text: string): string {
  return text
    .replace(/\s*(?:\([^)]*\)|\[[^\]]*\])/g, '')
    .replace(ISO_TIME, '$1')
    .replace(CLOCK_OR_ZONE, '')
    .replace(/^[\s,]+|[\s,]+$/g, '');
}

function parseOneLocalizedDate(raw: string, locale: string): Date | null {
  const text = calendarDayText(normalizeLocalizedDateText(raw, locale));
  const patterns = localeDatePatterns(locale);
  const own = matchDatePattern(patterns.single, text);
  if (own) return own[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return parseISO(text);
  const groups = text.match(/\d+/g) ?? [];
  if (!hasForeignLetters(text, patterns.letters, locale)) return numericDate(groups, locale);
  if (groups.length === 3) return null;
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) return null;
  const date = new Date(timestamp);
  // `Date.parse()` turns "Feb 30" into March 2: the written day has to survive.
  const day = groups.find((group) => group.length <= 2);
  return day === undefined || Number(day) === date.getDate() ? date : null;
}

function parseExplicitDate(text: string, dateFormat: LyraDateInputFormat): string | null {
  if (isValidIsoDate(text)) return text;
  if (dateFormat === 'YYYY-MM-DD') return null;
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const monthFirst = dateFormat === 'MM/DD/YYYY';
  const month = match[monthFirst ? 1 : 2]!.padStart(2, '0');
  const day = match[monthFirst ? 2 : 1]!.padStart(2, '0');
  const iso = `${match[3]}-${month}-${day}`;
  return isValidIsoDate(iso) ? iso : null;
}

function parseSingleDateText(raw: string, ctx: DateInputFormatContext): string | null {
  if (ctx.dateFormat !== 'auto') {
    return parseExplicitDate(normalizeLocalizedDateText(raw, ctx.effectiveLocale), ctx.dateFormat);
  }
  const parsed = parseOneLocalizedDate(raw, ctx.effectiveLocale);
  return parsed ? formatISO(parsed) : null;
}

function localizedRangeSeparator(locale: string): string {
  const formatter = dateTimeFormat(locale, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  try {
    const parts = formatter.formatRangeToParts(
      localDate(2026, 0, 2),
      localDate(2026, 0, 3),
    );
    const firstEnd = parts.findIndex((part) => part.source === 'endRange');
    let lastStart = -1;
    for (let index = 0; index < firstEnd; index++) {
      if (parts[index]?.source === 'startRange') lastStart = index;
    }
    const separator = parts
      .slice(lastStart + 1, firstEnd)
      .map((part) => part.value)
      .join('');
    return normalizeLocalizedDateText(separator, locale) || '–';
  } catch {
    return '–';
  }
}

function parseRangeDateText(
  raw: string,
  currentValue: string,
  currentDisplayText: string,
  ctx: DateInputFormatContext,
): string | null {
  raw = normalizeLocalizedDateText(raw, ctx.effectiveLocale);
  if (
    raw === normalizeLocalizedDateText(currentDisplayText, ctx.effectiveLocale) &&
    currentValue.includes('/')
  ) {
    return normalizeDateInputValue(currentValue, ctx);
  }
  if (ctx.dateFormat === 'auto') raw = calendarDayText(raw);
  if (ctx.allowOpenRange && ctx.granularity === 'day') {
    if (/^\d{4}-\d{2}-\d{2}\/$/.test(raw)) {
      const start = raw.slice(0, -1);
      return parseStrictISO(start) ? raw : null;
    }
    if (/^\/\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const end = raw.slice(1);
      return parseStrictISO(end) ? raw : null;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [a, b] = raw.split('/');
    const from = parseISO(a!);
    const to = parseISO(b!);
    if (!from || !to) return null;
    return from <= to ? raw : `${b}/${a}`;
  }
  if (ctx.dateFormat !== 'auto') {
    const [start, end = start, ...extra] = raw.split(/[–—]|\s-\s/u, 3);
    if (!start || !end || extra.length) return null;
    const from = parseExplicitDate(start.trim(), ctx.dateFormat);
    const to = parseExplicitDate(end.trim(), ctx.dateFormat);
    if (!from || !to) return null;
    return from <= to ? `${from}/${to}` : `${to}/${from}`;
  }
  const patterns = localeDatePatterns(ctx.effectiveLocale);
  let pair: [Date, Date] | null = null;
  for (const pattern of [...patterns.ranges, patterns.single]) {
    pair ??= matchDatePattern(pattern, raw);
  }
  if (!pair) {
    const groups = raw.match(/\d+/g) ?? [];
    if (!hasForeignLetters(raw, patterns.letters, ctx.effectiveLocale)) {
      if (groups.length !== 6) return null;
      const from = numericDate(groups.slice(0, 3), ctx.effectiveLocale);
      const to = numericDate(groups.slice(3), ctx.effectiveLocale);
      pair = from && to ? [from, to] : null;
    } else {
      const separator = localizedRangeSeparator(ctx.effectiveLocale);
      const idx = raw.indexOf(separator);
      if (idx === -1) return null;
      const from = parseOneLocalizedDate(raw.slice(0, idx).trim(), ctx.effectiveLocale);
      const to = parseOneLocalizedDate(raw.slice(idx + separator.length).trim(), ctx.effectiveLocale);
      pair = from && to ? [from, to] : null;
    }
  }
  if (!pair) return null;
  const [from, to] = pair[0] <= pair[1] ? pair : [pair[1], pair[0]];
  const start = formatISO(from);
  const end = formatISO(to);
  return start && end ? `${start}/${end}` : null;
}

// Longer than any date or range with times and zones. The patterns take quadratic time on a long run
// of spaces, so a longer paste is refused before any of them reads it.
const MAX_DATE_TEXT = 256;

export function parseDateInputFieldText(
  text: string,
  currentValue: string,
  currentDisplayText: string,
  ctx: DateInputFormatContext,
): string | null {
  text = text.trim();
  if (text.length > MAX_DATE_TEXT) return null;
  if (isCoarseGranularity(ctx.granularity)) {
    return normalizeDateInputValue(normalizeLocalizedDateText(text, ctx.effectiveLocale), ctx) || null;
  }
  if (ctx.rangeMode) return parseRangeDateText(text, currentValue, currentDisplayText, ctx);
  if (ctx.granularity === 'week') {
    const parsed = parseRangeDateText(text, currentValue, currentDisplayText, ctx) ?? parseSingleDateText(text, ctx);
    return parsed ? normalizeDateInputValue(parsed, ctx) : null;
  }
  return parseSingleDateText(text, ctx);
}
