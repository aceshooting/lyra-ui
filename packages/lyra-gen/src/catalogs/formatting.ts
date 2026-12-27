import type { JsonValue, LyraGenSchema } from '../types.js';
import { formattingLocale, numberFormatUnits } from './number-format.js';
import { choice, count, object } from './shared.js';

/** Canonical field names keep table rows closed while converters preserve caller column keys. */
export const tableFields = Object.freeze(Array.from({ length: 16 }, (_, i) => `c${i}`));
/** The bounded column format shared by table and data-grid roles. */
export const columnFormat: LyraGenSchema = { anyOf: [
  object({
    kind: choice('number'),
    style: choice('decimal', 'currency', 'percent', 'unit'),
    currency: { type: 'string', minLength: 3, maxLength: 3 },
    currencyKey: choice(...tableFields),
    currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'),
    unit: choice(...numberFormatUnits),
    unitDisplay: choice('short', 'long', 'narrow'),
    notation: choice('standard', 'compact'),
    minimumFractionDigits: count(20),
    maximumFractionDigits: count(20),
    // A BCP 47 tag (validated with Intl.getCanonicalLocales when the table is prepared).
    locale: { type: 'string', minLength: 1, maxLength: 35 },
  }, ['kind']),
  object({ kind: choice('date', 'datetime'), timeZone: choice('UTC') }, ['kind', 'timeZone']),
] };

/** How a number column displays its values; `decimal` (the default) is a plain localized number. */
type TableNumberStyle = 'decimal' | 'currency' | 'percent' | 'unit';

/**
 * Locale-aware number display, a closed subset of `Intl.NumberFormat` options. `currency` is an
 * ISO 4217 code; `currencyKey` names the row field holding each row's code, and wins over
 * `currency` when that cell holds a valid code. `percent` expects a ratio (0.25 displays as 25%).
 * `locale` is a BCP 47 language tag that formats this column instead of the view locale; it changes
 * the display only, never sorting or exported values.
 */
export interface TableNumberFormat {
  readonly kind: 'number';
  readonly style?: TableNumberStyle;
  readonly currency?: string;
  readonly currencyKey?: string;
  readonly currencyDisplay?: 'symbol' | 'narrowSymbol' | 'code' | 'name';
  readonly unit?: string;
  readonly unitDisplay?: 'short' | 'long' | 'narrow';
  readonly notation?: 'standard' | 'compact';
  readonly minimumFractionDigits?: number;
  readonly maximumFractionDigits?: number;
  readonly locale?: string;
}

/** Display metadata never changes the admitted numeric or ISO value. */
export type TableValueFormat =
  | TableNumberFormat
  | { readonly kind: 'date' | 'datetime'; readonly timeZone: 'UTC' };

const CURRENCY_CODE = /^[A-Z]{3}$/u;
const isCurrencyCode = (value: unknown): value is string => typeof value === 'string' && CURRENCY_CODE.test(value);
/** A column `currency` is accepted in either case and displayed as its uppercase code. */
const columnCurrency = (value: string | undefined): string | undefined => value?.toUpperCase();

/** The canonical form of one BCP 47 language tag, or `undefined` when it is not one. */
function canonicalLocale(value: unknown): string | undefined {
  if (typeof value !== 'string' || value === '') return undefined;
  try { return Intl.getCanonicalLocales(value)[0]; } catch { return undefined; }
}

/** Explains why a schema-valid format's fields contradict each other, or returns `undefined`. */
export function tableFormatProblem(format: TableValueFormat | undefined): string | undefined {
  if (format?.kind !== 'number') return undefined;
  if (format.locale !== undefined && canonicalLocale(format.locale) === undefined) return 'A column locale is a valid BCP 47 language tag.';
  const style = format.style ?? 'decimal';
  if (style === 'currency') {
    if (format.currency === undefined && format.currencyKey === undefined) return 'Currency columns need a currency or a currencyKey.';
    if (format.currency !== undefined && !isCurrencyCode(columnCurrency(format.currency))) return 'A currency is a three-letter ISO 4217 code.';
  } else if (format.currency !== undefined || format.currencyKey !== undefined || format.currencyDisplay !== undefined) {
    return 'Only currency columns accept currency, currencyKey or currencyDisplay.';
  }
  if (style === 'unit') {
    if (format.unit === undefined) return 'Unit columns need a unit.';
  } else if (format.unit !== undefined || format.unitDisplay !== undefined) {
    return 'Only unit columns accept unit or unitDisplay.';
  }
  return undefined;
}

function numberOptions(format: TableNumberFormat, currency: string | undefined): Intl.NumberFormatOptions {
  const style = format.style === 'currency' && currency === undefined ? 'decimal' : format.style ?? 'decimal';
  const minimum = format.minimumFractionDigits;
  const maximum = format.maximumFractionDigits;
  return {
    ...(style === 'decimal' ? {} : { style }),
    ...(style === 'currency' ? { currency, ...(format.currencyDisplay ? { currencyDisplay: format.currencyDisplay } : {}) } : {}),
    ...(style === 'unit' ? { unit: format.unit, ...(format.unitDisplay ? { unitDisplay: format.unitDisplay } : {}) } : {}),
    ...(format.notation ? { notation: format.notation } : {}),
    ...(minimum === undefined ? {} : { minimumFractionDigits: minimum }),
    // The plain number format keeps its long-standing three-digit default.
    ...(maximum !== undefined ? { maximumFractionDigits: Math.max(maximum, minimum ?? 0) }
      : style === 'decimal' && format.notation === undefined ? { maximumFractionDigits: Math.max(3, minimum ?? 0) } : {}),
  };
}

/**
 * Formatter for one number column in one locale; the column's own `locale` wins over `locale`.
 * `rowCurrency` is the row's `currencyKey` cell;
 * an invalid or missing code falls back to the column `currency`, then to a plain number.
 * Non-finite and non-numeric values display as their plain text.
 */
export function tableNumberFormatter(format: TableNumberFormat, locale: string): (value: JsonValue | undefined, rowCurrency?: unknown) => string {
  const formatters = new Map<string, Intl.NumberFormat | undefined>();
  const broken = tableFormatProblem(format) !== undefined;
  const displayLocale = formattingLocale(canonicalLocale(format.locale) ?? locale);
  return (value, rowCurrency) => {
    const plain = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
    if (broken || typeof value !== 'number' || !Number.isFinite(value)) return plain;
    const currency = format.style !== 'currency' ? undefined
      : format.currencyKey !== undefined && isCurrencyCode(rowCurrency) ? rowCurrency : columnCurrency(format.currency);
    const cacheKey = currency ?? '';
    if (!formatters.has(cacheKey)) {
      let formatter: Intl.NumberFormat | undefined;
      try { formatter = new Intl.NumberFormat(displayLocale, numberOptions(format, currency)); } catch { formatter = undefined; }
      formatters.set(cacheKey, formatter);
    }
    return formatters.get(cacheKey)?.format(value) ?? plain;
  };
}

function isoDate(value: string, datetime: boolean): Date | undefined {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value.slice(0, 10));
  if (!date) return undefined;
  const [, year, month, day] = date;
  const calendar = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (calendar.getUTCFullYear() !== Number(year) || calendar.getUTCMonth() + 1 !== Number(month) || calendar.getUTCDate() !== Number(day)) return undefined;
  if (!datetime) return value.length === 10 ? calendar : undefined;
  const time = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/u.exec(value);
  if (!time || Number(time[1]) > 23 || Number(time[2]) > 59 || Number(time[3]) > 59 || Number(time[4] ?? 0) > 23 || Number(time[5] ?? 0) > 59) return undefined;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? instant : undefined;
}

const plainFormatters = new Map<string, Intl.NumberFormat>();
/**
 * An unformatted finite number in the locale, with the plain number format's three-digit default,
 * so `0.1 + 0.2` reads "0.3" and a large value gets the locale's grouping.
 */
function formatPlainNumber(value: number, requestedLocale: string): string {
  const locale = formattingLocale(requestedLocale);
  let formatter = plainFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
    if (plainFormatters.size >= 64) plainFormatters.clear();
    plainFormatters.set(locale, formatter);
  }
  return formatter.format(value);
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function cachedDateFormatter(kind: 'date' | 'datetime', requestedLocale: string): Intl.DateTimeFormat {
  const locale = formattingLocale(requestedLocale);
  const key = `${locale}\u0000${kind}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(kind === 'datetime' ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' as const } : {}),
    });
    if (dateFormatters.size >= 64) dateFormatters.clear();
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

/**
 * Reusable formatter for one column in one locale, building its `Intl` formatter once outside row loops.
 */
export function tableValueFormatter(
  format: TableValueFormat | undefined,
  locale: string,
): (value: JsonValue | undefined, rowCurrency?: unknown) => string {
  if (!format) {
    return value => {
      if (typeof value === 'number' && Number.isFinite(value)) return formatPlainNumber(value, locale);
      return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
    };
  }
  if (format.kind === 'number') return tableNumberFormatter(format, locale);
  const datetime = format.kind === 'datetime';
  const formatter = cachedDateFormatter(format.kind, locale);
  return value => {
    const plain = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
    if (typeof value !== 'string') return plain;
    const instant = isoDate(value, datetime);
    return instant ? formatter.format(instant) : plain;
  };
}

/**
 * Strict opt-in formatting: strings never become numbers and arbitrary text never becomes dates.
 * Without a format, finite numbers still display in the locale (`formatPlainNumber`).
 * `rowCurrency` is the row's `currencyKey` cell for per-row currency columns.
 */
export function formatTableValue(value: JsonValue | undefined, format: TableValueFormat | undefined, locale: string, rowCurrency?: unknown): string {
  const plain = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
  if (!format) return typeof value === 'number' && Number.isFinite(value) ? formatPlainNumber(value, locale) : plain;
  if (format.kind === 'number') return tableNumberFormatter(format, locale)(value, rowCurrency);
  if (typeof value !== 'string') return plain;
  const instant = isoDate(value, format.kind === 'datetime');
  if (!instant) return plain;
  return cachedDateFormatter(format.kind, locale).format(instant);
}

/**
 * The value a formatted column sorts by: finite numbers stay numbers and valid ISO dates become
 * their instant, so ordering never follows the localized display text. Anything else sorts as its
 * plain text, and null or missing cells sort last.
 */
export function tableSortValue(value: JsonValue | undefined, format: TableValueFormat | undefined): number | string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return String(value);
  if (typeof value !== 'string') return null;
  if (format === undefined || format.kind === 'number') return value;
  return isoDate(value, format.kind === 'datetime')?.getTime() ?? value;
}
