import type { JsonValue, LyraGenPropertyProblem, LyraGenSchema } from '../types.js';
import { choice, count, object } from './shared.js';

export const numberFormatUnits = ['percent', 'second', 'minute', 'hour', 'day', 'week', 'month', 'year', 'millisecond', 'byte',
  'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'meter', 'kilometer', 'mile', 'kilogram', 'gram',
  'celsius', 'fahrenheit', 'liter'] as const;

/** The `unit` of a `time` format: what one step of the numeric value means. */
const clockUnits: ReadonlySet<string> = new Set(['hour', 'minute', 'second']);
/** The `unit` of a `duration` format. */
const durationUnits: ReadonlySet<string> = new Set(['millisecond', 'second', 'minute', 'hour', 'day']);
const unitMilliseconds: Readonly<Record<string, number>> = { millisecond: 1, second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000 };

/**
 * The one number-format vocabulary every numeric role, computation and `stat` shares. `time` shows a
 * fractional `unit` (hour by default) as a clock time of day; `duration` shows it as an elapsed span.
 */
export const numberFormat: LyraGenSchema = object({
  style: choice('decimal', 'currency', 'percent', 'unit', 'time', 'duration'),
  currency: { type: 'string', minLength: 3, maxLength: 3 },
  currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'),
  unit: choice(...numberFormatUnits),
  unitDisplay: choice('short', 'long', 'narrow'),
  minimumFractionDigits: count(20),
  maximumFractionDigits: count(20),
  notation: choice('standard', 'compact'),
  hourCycle: choice('h12', 'h23'),
}, ['style']);

const formatProblems = {
  currency: 'Currency formats need a currency, and only currency formats take one.',
  code: 'A currency is a three-letter ISO 4217 code.',
  currencyDisplay: 'Only currency formats take currencyDisplay.',
  time: 'Time formats take unit hour, minute or second.',
  duration: 'Duration formats take unit millisecond, second, minute, hour or day.',
  unitDisplay: 'Time formats take no unitDisplay.',
  unit: 'Unit formats need a unit, and only unit formats take a unit.',
  hourCycle: 'Only time formats take hourCycle.',
};

/** A renderer checking a computed format only needs to know whether it is valid. */
export function numberFormatIssue(format: Readonly<Record<string, JsonValue>>): keyof typeof formatProblems | undefined {
  const style = format['style'];
  if ((style === 'currency') !== (format['currency'] !== undefined)) return 'currency';
  if (typeof format['currency'] === 'string' && !/^[A-Za-z]{3}$/u.test(format['currency'])) return 'code';
  if (format['currencyDisplay'] !== undefined && style !== 'currency') return 'currencyDisplay';
  const clock = style === 'time';
  const duration = style === 'duration';
  if (clock || duration) {
    const unit = format['unit'];
    if (unit !== undefined && !(clock ? clockUnits : durationUnits).has(unit as string)) return clock ? 'time' : 'duration';
    if (format['unitDisplay'] !== undefined && clock) return 'unitDisplay';
  } else if ((style === 'unit') !== (format['unit'] !== undefined)) {
    // unitDisplay only affects unit styles; Intl ignores it elsewhere, so it is accepted there.
    return 'unit';
  }
  if (format['hourCycle'] !== undefined && !clock) return 'hourCycle';
  return undefined;
}

/** Why a schema-valid number format contradicts itself, or `undefined`. */
export function numberFormatProblem(format: Readonly<Record<string, JsonValue>>): string | undefined {
  const issue = numberFormatIssue(format);
  return issue && formatProblems[issue];
}

/** `Intl.NumberFormat` options of a validated number format; a maximum below the minimum rises to it. */
function numberFormatOptions(format: Readonly<Record<string, JsonValue>>): Intl.NumberFormatOptions {
  const { hourCycle: _hourCycle, ...rest } = format;
  const options = rest as Intl.NumberFormatOptions;
  return { ...options, ...(options.currency === undefined ? {} : { currency: options.currency.toUpperCase() }), ...(options.maximumFractionDigits === undefined ? {} : {
    maximumFractionDigits: Math.max(options.maximumFractionDigits, options.minimumFractionDigits ?? 0),
  }) };
}

/** A three-letter ISO 4217 code in either case; the adapters display it uppercase. */
const isCurrencyCode = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z]{3}$/u.test(value);

/** Cross-field problems of a shared `format`, reported at `/format` before rendering. */
export function numberFormatProblems(props: Readonly<Record<string, JsonValue>>): readonly LyraGenPropertyProblem[] {
  const format = props['format'];
  if (format === undefined || format === null || typeof format !== 'object' || Array.isArray(format)) return [];
  const options = format as Readonly<Record<string, JsonValue>>;
  if (options['style'] === 'currency' && options['currency'] === undefined) return [{ path: '/format', message: 'A currency format needs a currency.', hint: 'Add "currency" with a three-letter ISO 4217 code such as "EUR", or use another style.' }];
  if (options['style'] !== 'currency' && options['currency'] !== undefined) return [{ path: '/format/currency', message: 'Only a currency format accepts a currency.', hint: 'Set "style": "currency", or remove "currency".' }];
  if (options['currency'] !== undefined && !isCurrencyCode(options['currency'])) return [{ path: '/format/currency', message: 'A currency is a three-letter ISO 4217 code.', hint: 'Use a code such as "EUR", "USD" or "JPY".' }];
  if (options['style'] === 'time' || options['style'] === 'duration') {
    const problem = numberFormatProblem(options);
    return problem === undefined ? [] : [{ path: '/format', message: problem }];
  }
  if (options['style'] === 'unit' && options['unit'] === undefined) return [{ path: '/format', message: 'A unit format needs a unit.', hint: 'Add "unit", such as "kilometer" or "percent", or use another style.' }];
  if (options['style'] !== 'unit' && options['unit'] !== undefined) return [{ path: '/format/unit', message: 'Only a unit format accepts a unit.', hint: 'Set "style": "unit", or remove "unit".' }];
  const problem = numberFormatProblem(options);
  return problem === undefined ? [] : [{ path: '/format', message: problem }];
}

interface DurationFormatLike { format(duration: Readonly<Record<string, number>>): string }
type DurationFormatConstructor = new (locale: string, options: { readonly style: string }) => DurationFormatLike;

/** The fields a duration of each input unit shows, largest first and ending at its precision: 2.5 hours reads 2 hr 30 min. */
const durationFields: Readonly<Record<string, readonly string[]>> = {
  day: ['day', 'hour'],
  hour: ['hour', 'minute'],
  minute: ['hour', 'minute', 'second'],
  second: ['hour', 'minute', 'second'],
  millisecond: ['hour', 'minute', 'second', 'millisecond'],
};

function clockFormatter(format: Readonly<Record<string, JsonValue>>, locale: string): (value: number) => string {
  const unit = (format['unit'] as string | undefined) ?? 'hour';
  const step = unit === 'second' ? 1000 : 60_000;
  const intl = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', ...(unit === 'second' ? { second: '2-digit' } : {}),
    ...(format['hourCycle'] === undefined ? {} : { hourCycle: format['hourCycle'] as 'h12' | 'h23' }) });
  return value => {
    if (!Number.isFinite(value)) return String(value);
    const day = unitMilliseconds['day']!;
    // A clock repeats every day, so 25 reads as 01:00 and -1 as 23:00. Reducing modulo one day in
    // input units first keeps a huge finite input from overflowing to Infinity once scaled.
    const perDay = day / unitMilliseconds[unit]!;
    const milliseconds = (((Math.round((value % perDay) * unitMilliseconds[unit]! / step) * step) % day) + day) % day;
    return intl.format(new Date(milliseconds));
  };
}

function durationFormatter(format: Readonly<Record<string, JsonValue>>, locale: string): (value: number) => string {
  const unit = (format['unit'] as string | undefined) ?? 'hour';
  const display = (format['unitDisplay'] as 'short' | 'long' | 'narrow' | undefined) ?? 'short';
  const fields = durationFields[unit]!;
  const smallest = fields[fields.length - 1]!;
  const step = unitMilliseconds[smallest]!;
  const spans = fields.map(field => ({ field, size: unitMilliseconds[field]! }));
  const DurationFormat = (Intl as unknown as { readonly DurationFormat?: DurationFormatConstructor }).DurationFormat;
  const native = DurationFormat ? new DurationFormat(locale, { style: display }) : undefined;
  const list = new Intl.ListFormat(locale, { type: 'unit', style: display });
  const minus = new Intl.NumberFormat(locale).formatToParts(-1).find(part => part.type === 'minusSign')?.value ?? '-';
  const fieldFormatters = new Map<string, Intl.NumberFormat>();
  const fieldFormatter = (field: string): Intl.NumberFormat => {
    let formatter = fieldFormatters.get(field);
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, { style: 'unit', unit: field, unitDisplay: display });
      fieldFormatters.set(field, formatter);
    }
    return formatter;
  };
  return value => {
    if (!Number.isFinite(value)) return String(value);
    let remainder = Math.round(Math.abs(value) * unitMilliseconds[unit]! / step) * step;
    // Beyond exact integer milliseconds the split into fields is meaningless (and overflows to
    // Infinity for huge inputs), so such a value reads as one amount in its own unit.
    if (!Number.isSafeInteger(remainder)) return fieldFormatter(unit).format(value);
    const parts: Record<string, number> = {};
    for (const { field, size } of spans) { parts[`${field}s`] = Math.floor(remainder / size); remainder -= (parts[`${field}s`] as number) * size; }
    const present = spans.filter(({ field }) => parts[`${field}s`] !== 0);
    const shown = present.length ? present : [spans[spans.length - 1]!];
    const negative = value < 0 && present.length > 0;
    // A negative span is formatted signed, so the locale places its sign (Swahili reads "saa -2");
    // only where a locale's pattern for the amount drops the number, and so the sign, is it prefixed.
    if (native && present.length) {
      const unsigned = native.format(parts);
      if (!negative) return unsigned;
      const signed = native.format(Object.fromEntries(Object.entries(parts).map(([field, amount]) => [field, amount === 0 ? 0 : -amount])));
      return signed !== unsigned ? signed : minus + unsigned;
    }
    const unitFormats = shown.map(({ field }) => fieldFormatter(field).format(parts[`${field}s`] as number));
    if (negative) {
      const first = parts[`${shown[0]!.field}s`] as number;
      const signed = fieldFormatter(shown[0]!.field).format(-first);
      unitFormats[0] = signed !== unitFormats[0] ? signed : minus + unitFormats[0];
    }
    return list.format(unitFormats);
  };
}

/**
 * Locale-bound formatter of a validated number format. It throws a `TypeError` for a format whose
 * fields contradict each other, so a bad format fails the view instead of showing wrong text.
 */
export function numberFormatter(format: Readonly<Record<string, JsonValue>>, requestedLocale: string): (value: number) => string {
  const locale = formattingLocale(requestedLocale);
  const problem = numberFormatProblem(format);
  if (problem !== undefined) throw new TypeError(problem);
  return admittedNumberFormatter(format, locale);
}

/** Shared formatter for options already checked against the number schema and cross-field rules. */
export function admittedNumberFormatter(format: Readonly<Record<string, JsonValue>>, locale: string): (value: number) => string {
  if (format['style'] === 'time') return clockFormatter(format, locale);
  if (format['style'] === 'duration') return durationFormatter(format, locale);
  return new Intl.NumberFormat(locale, numberFormatOptions(format)).format;
}

/** @internal A number's display text with every digit kept (to 12 places) so a rounded or compact display can reveal its exact value. */
export function exactNumberText(format: Readonly<Record<string, JsonValue>> | undefined, value: number, requestedLocale: string): string {
  const locale = formattingLocale(requestedLocale);
  const options = format === undefined ? {} : numberFormatOptions(format);
  return new Intl.NumberFormat(locale, { ...options, notation: 'standard', minimumFractionDigits: undefined, maximumFractionDigits: 12 }).format(value);
}

const formattingLocales = new Map<string, string>();

/**
 * A locale every `Intl` constructor accepts: the canonical form of a valid tag (an
 * underscore tag such as `fr_FR` reads as `fr-FR`), and English for a missing, undetermined (`und`),
 * malformed or private-use-only (`x-acme`) one, which would otherwise make the formatter throw.
 * English keeps an unlocalized context deterministic (`und` would resolve to the platform's default
 * locale, which differs between machines).
 */
export function formattingLocale(locale: string | undefined): string {
  if (!locale) return 'en';
  let safe = formattingLocales.get(locale);
  if (safe === undefined) {
    try {
      safe = Intl.getCanonicalLocales(locale.trim().replaceAll('_', '-'))[0]!;
    } catch {
      safe = 'en';
    }
    if (safe === 'und' || safe.startsWith('und-')) safe = 'en';
    // Bounded: arbitrary tags must not grow the cache without limit.
    if (formattingLocales.size >= 64) formattingLocales.clear();
    formattingLocales.set(locale, safe);
  }
  return safe;
}

/** The view locale a role adapter formats in. */
const localeOf = (context?: { readonly locale: string }): string => formattingLocale(context?.locale);

/** Convert a validated `format` into the element's host-owned `valueFormatter` in the generated view's locale. */
export function numberFormatProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  return { ...rest, valueFormatter: numberFormatter(format as Readonly<Record<string, JsonValue>>, localeOf(context)) };
}

/** `lr-lite-chart` takes one context formatter; the legend total stays the element's own. */
export function liteChartFormatProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  const display = numberFormatter(format as Readonly<Record<string, JsonValue>>, localeOf(context));
  return { ...rest, formatter: (shown: { readonly value: number; readonly surface: string }): string | undefined => shown.surface === 'legend' ? undefined : display(shown.value) };
}

/** `lr-gauge` shows `valueText` verbatim: a format fills it from `value` unless the node sets its own text. */
export function gaugeFormatProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  const display = numberFormatter(format as Readonly<Record<string, JsonValue>>, localeOf(context));
  return typeof rest['valueText'] === 'string' || typeof rest['value'] !== 'number' ? rest : { ...rest, valueText: display(rest['value']) };
}

/**
 * `lr-stat` shows `value` as text: a numeric value (with or without a `format`) becomes localized
 * text and, when rounding or compact notation hides digits, its exact value joins as `exactValue`.
 * String values pass through as written.
 */
export function statFormatProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, value, ...rest } = props;
  const spec = format as Readonly<Record<string, JsonValue>> | undefined;
  if (typeof value !== 'number') {
    if (spec !== undefined) numberFormatter(spec, localeOf(context));
    return { ...rest, ...(value === undefined ? {} : { value }) };
  }
  const locale = localeOf(context);
  const text = spec === undefined ? new Intl.NumberFormat(locale).format(value) : numberFormatter(spec, locale)(value);
  const exact = spec === undefined || (spec['style'] !== 'time' && spec['style'] !== 'duration') ? exactNumberText(spec, value, locale) : undefined;
  const authored = typeof rest['exactValue'] === 'string';
  return { ...rest, value: text, ...(!authored && exact !== undefined && exact !== text && Number.isFinite(value) ? { exactValue: exact } : {}) };
}

/** `lr-time-range` formats numeric handles with the shared number adapters, or epoch milliseconds as UTC dates. */
export function timeRangeProperties(
  props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string },
): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  const kind = (format as { readonly kind?: unknown }).kind;
  // A number format (with style) shares the numeric adapters; a date format (with kind) labels epoch milliseconds.
  if (kind === undefined) return numberFormatProperties(props, context);
  const formatter = new Intl.DateTimeFormat(localeOf(context), kind === 'datetime' ? { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' } : { dateStyle: 'medium', timeZone: 'UTC' });
  return { ...rest, valueFormatter: (value: number): string => Number.isFinite(value) && Math.abs(value) <= 8.64e15 ? formatter.format(value) : '' };
}

/** Adapters that leave a node unchanged without a `format`, so static export keeps those nodes. */
export const formatAdapters: ReadonlySet<unknown> = new Set([numberFormatProperties, liteChartFormatProperties, gaugeFormatProperties, statFormatProperties, timeRangeProperties]);
