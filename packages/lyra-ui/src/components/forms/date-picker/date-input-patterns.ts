import { formatIsoDate } from '../../../internal/calendar-date.js';
import { resolveIntlLocale } from '../../../internal/intl-cache.js';
import { stripBidiFormattingMarks, type LocaleDateField } from '../../../internal/locale-date.js';
import { dateTimeFormat, parseISO, localDate } from './calendar-core.js';

// Compiles display and locale date patterns and matches typed text against them.

export type DateField = LocaleDateField;

export type DateFields = Partial<Record<DateField, string>>;

/** Field owners: 0 = both endpoints, 1 = range start, 2 = range end. */
type DatePattern = { regex: RegExp; fields: [0 | 1 | 2, DateField][] };

type FormatPart = Intl.DateTimeFormatPart & { source?: string };

const DASH_CLASS = '[-\\u2010-\\u2015\\u2212~\\u301c\\uff5e]';

const DASH_LIKE = new RegExp(DASH_CLASS, 'u');

/** Regex for one literal: optional whitespace around its characters, any dash for any dash. */
function literalPattern(literal: string): string {
  const visible = Array.from(literal.replace(/\s+/gu, ''));
  if (!visible.length) return literal ? '\\s+' : '';
  const chars = visible.map((char) =>
    DASH_LIKE.test(char) ? DASH_CLASS : char.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&')
  );
  return `\\s*${chars.join('\\s*')}\\s*`;
}

function compileDatePattern(parts: readonly FormatPart[]): DatePattern | null {
  const fields: DatePattern['fields'] = [];
  const pieces: string[] = [];
  for (const part of parts) {
    if (part.type === 'day' || part.type === 'month' || part.type === 'year') {
      fields.push([part.source === 'startRange' ? 1 : part.source === 'endRange' ? 2 : 0, part.type]);
      pieces.push('(\\d{1,4})');
    } else {
      pieces.push(literalPattern(stripBidiFormattingMarks(part.value)));
    }
  }
  // Each endpoint needs exactly one day, month and year.
  for (const owner of [1, 2] as const) {
    for (const type of ['day', 'month', 'year'] as const) {
      if (fields.filter(([o, t]) => t === type && (o === 0 || o === owner)).length !== 1) return null;
    }
  }
  // A leading or trailing literal (e.g. ` \u0433.`) is optional.
  const first = pieces.indexOf('(\\d{1,4})');
  const last = pieces.lastIndexOf('(\\d{1,4})');
  const optional = (source: string) => (source ? `(?:${source})?` : '');
  const source =
    optional(pieces.slice(0, first).join('')) +
    pieces.slice(first, last + 1).join('') +
    optional(pieces.slice(last + 1).join(''));
  return { regex: new RegExp(`^\\s*${source}\\s*$`, 'iu'), fields };
}

type LocaleDatePatterns = { single: DatePattern | null; ranges: DatePattern[]; letters: string };

const localeDatePatternCache = new Map<string, LocaleDatePatterns>();

const MAX_LOCALE_DATE_PATTERNS = 64;

/** Compiled once per locale: parsing runs on every commit and, inside a combined date-time field,
 * on every keystroke. The expressions carry no global or sticky flag, so sharing them is safe. */
export function localeDatePatterns(locale: string): LocaleDatePatterns {
  const cached = localeDatePatternCache.get(locale);
  if (cached) {
    localeDatePatternCache.delete(locale);
    localeDatePatternCache.set(locale, cached);
    return cached;
  }
  const patterns = compileLocaleDatePatterns(locale);
  if (localeDatePatternCache.size >= MAX_LOCALE_DATE_PATTERNS) {
    const oldest = localeDatePatternCache.keys().next().value;
    if (oldest !== undefined) localeDatePatternCache.delete(oldest);
  }
  localeDatePatternCache.set(locale, patterns);
  return patterns;
}

function compileLocaleDatePatterns(locale: string): LocaleDatePatterns {
  const formatter = dateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric' });
  let letters = '';
  const compile = (parts: readonly FormatPart[]) => {
    for (const part of parts) {
      if (part.type === 'literal') letters += (part.value.match(/\p{L}/gu) ?? []).join('');
    }
    return compileDatePattern(parts);
  };
  let single: DatePattern | null = null;
  try {
    single = compile(formatter.formatToParts(localDate(2026, 0, 2)));
  } catch {
    // The order-based numeric parse still applies.
  }
  const ranges: DatePattern[] = [];
  // Day-only, month+day and all-field differences: every shape formatRange() collapses to.
  for (const [from, to] of [
    [localDate(2026, 0, 2), localDate(2026, 0, 3)],
    [localDate(2026, 0, 2), localDate(2026, 1, 3)],
    [localDate(2025, 0, 2), localDate(2026, 1, 3)],
  ] as const) {
    try {
      const pattern = compile(formatter.formatRangeToParts(from, to));
      if (pattern) ranges.push(pattern);
    } catch {
      // Typed ranges fall back to six digit groups.
    }
  }
  return { single, ranges, letters: localeLowerCase(letters, locale) };
}

export function localeLowerCase(text: string, locale: string): string {
  // resolveIntlLocale() returns a canonical tag, which toLocaleLowerCase() never rejects.
  return text.toLocaleLowerCase(resolveIntlLocale(locale));
}

/** A valid local date from digit groups; a one- or two-digit year means 20xx. */
export function dateFromFields({ day, month, year }: DateFields): Date | null {
  if (!day || !month || !year) return null;
  const fullYear = year.length <= 2 ? 2000 + Number(year) : Number(year);
  return parseISO(formatIsoDate(fullYear, Number(month), Number(day)));
}

export function matchDatePattern(pattern: DatePattern | null, text: string): [Date, Date] | null {
  const match = pattern?.regex.exec(text);
  if (!pattern || !match) return null;
  const start: DateFields = {};
  const end: DateFields = {};
  pattern.fields.forEach(([owner, type], index) => {
    if (owner !== 2) start[type] = match[index + 1];
    if (owner !== 1) end[type] = match[index + 1];
  });
  const from = dateFromFields(start);
  const to = dateFromFields(end);
  return from && to ? [from, to] : null;
}
