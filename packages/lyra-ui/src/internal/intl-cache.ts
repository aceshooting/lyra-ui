/**
 * Shared memoized `Intl` formatter factories. Constructing an
 * `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.DisplayNames` / `Intl.ListFormat` /
 * `Intl.RelativeTimeFormat` / `Intl.PluralRules` / `Intl.Collator` / `Intl.Segmenter` performs an
 * ICU locale-data lookup that is orders of magnitude slower than reusing an existing instance, and
 * per-row template loops (table cells, chart points, feed entries) would otherwise pay that cost
 * once per row on every render pass.
 *
 * The lean cache core (`intl-cache-core.ts`) and option-bag inspector (`intl-cache-options.ts`)
 * are split out so callers that only need `resolveIntlLocale`, `getPlainNumberFormat`,
 * `getPlainDateTimeFormat`, `getPlainListFormat`, `getMessageNumberFormat`, or
 * `getDefaultPluralRules` tree-shake the full option vocabularies and unused formatter families
 * cleanly.
 */
import { cacheBounded } from './bounded-cache.js';
import {
  createFormatterCache,
  getCached,
  plainCacheKey,
  resolveIntlLocale,
} from './intl-cache-core.js';
import {
  collatorOptions,
  dateOptions,
  displayNamesOptions,
  getFormatter,
  listOptions,
  numberOptions,
  pluralOptions,
  relativeOptions,
  segmenterOptions,
} from './intl-cache-options.js';

export { resolveIntlLocale } from './intl-cache-core.js';

const numberFormatCache = /* @__PURE__ */ createFormatterCache<Intl.NumberFormat>();
const dateTimeFormatCache = /* @__PURE__ */ createFormatterCache<Intl.DateTimeFormat>();
const displayNamesCache = /* @__PURE__ */ createFormatterCache<Intl.DisplayNames>();
const listFormatCache = /* @__PURE__ */ createFormatterCache<Intl.ListFormat>();
const relativeTimeFormatCache = /* @__PURE__ */ createFormatterCache<Intl.RelativeTimeFormat>();
const pluralRulesCache = /* @__PURE__ */ createFormatterCache<Intl.PluralRules>();
const collatorCache = /* @__PURE__ */ createFormatterCache<Intl.Collator>();
const segmenterCache = /* @__PURE__ */ createFormatterCache<Intl.Segmenter>();

/**
 * A shared `Intl.NumberFormat` for the given locale and options. `undefined` and malformed input
 * safely select the library's deterministic English fallback. `shared: false` returns a fresh
 * instance for a caller that memoizes what it derives: a catalog resolving one formatter per entry
 * would otherwise evict every other component's shared formatter.
 */
export function getNumberFormat(
  locale: string | undefined,
  options?: Intl.NumberFormatOptions,
  shared?: boolean,
): Intl.NumberFormat {
  return getFormatter(
    locale,
    options,
    numberFormatCache,
    numberOptions,
    (safeLocale, captured) => new Intl.NumberFormat(safeLocale, captured),
    shared,
  );
}

/**
 * {@link getNumberFormat} for plain option literals the library writes itself: the same cache entry,
 * without the option inspection a caller-owned bag needs. Every component carries this one.
 */
export function getPlainNumberFormat(locale: string, options?: Readonly<Intl.NumberFormatOptions>): Intl.NumberFormat {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(numberFormatCache, plainCacheKey(safeLocale, options), () => new Intl.NumberFormat(safeLocale, options));
}

/**
 * Verified English locales whose default `Intl.NumberFormat` uses ASCII digits and 3-digit comma
 * grouping (`9,800`, `1,000,000`) identically across Chromium, Firefox, and WebKit (excluding
 * regions with lakh, space, or dot grouping such as `en-IN`, `en-ZA`, and European English).
 */
const FAST_COMMA_GROUPED_LOCALE =
  /^(?:auto|und|en(?:[-_](?:us|gb|au|ca|nz|ie|sg|hk|ph|001))?)$/u;

function groupAsciiDigits(digits: string): string {
  const length = digits.length;
  if (length <= 3) return digits;
  const first = length % 3 || 3;
  let result = digits.slice(0, first);
  for (let index = first; index < length; index += 3) {
    result += `,${digits.slice(index, index + 3)}`;
  }
  return result;
}

/**
 * Formats a plain number identically to `getPlainNumberFormat(locale).format(value)`, avoiding
 * cold `Intl.NumberFormat` construction for verified non-negative integers.
 */
export function formatPlainInteger(locale: string, value: number): string {
  if (Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER && !Object.is(value, -0)) {
    const trimmed = locale.trim();
    if (
      trimmed === '' ||
      trimmed === 'en' ||
      trimmed === 'en-US' ||
      trimmed === 'en-GB' ||
      FAST_COMMA_GROUPED_LOCALE.test(trimmed.toLowerCase())
    ) {
      return value < 1000 ? String(value) : groupAsciiDigits(String(value));
    }
  }
  return getPlainNumberFormat(locale).format(value);
}

const messageNumberOptions = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ Object.create(null) as Intl.NumberFormatOptions,
  { maximumFractionDigits: 20, useGrouping: false },
);
const messageNumberKey = '\u0000maximumFractionDigits=n20\u0000useGrouping=b0';

/** Numeric message substitution uses one fixed option set across all callers. */
export function getMessageNumberFormat(locale: string): Intl.NumberFormat {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(
    numberFormatCache,
    safeLocale + messageNumberKey,
    () => new Intl.NumberFormat(safeLocale, messageNumberOptions),
  );
}

/** The shared option-less `Intl.PluralRules` for a locale: the same cache entry
 *  {@link getPluralRules} returns without options, without its option-bag capture. */
export function getDefaultPluralRules(locale: string): Intl.PluralRules {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(pluralRulesCache, safeLocale, () => new Intl.PluralRules(safeLocale));
}

/** A shared `Intl.DateTimeFormat` for the given locale and options. */
export function getDateTimeFormat(locale: string | undefined, options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return getFormatter(
    locale,
    options,
    dateTimeFormatCache,
    dateOptions,
    (safeLocale, captured) => new Intl.DateTimeFormat(safeLocale, captured),
  );
}

/**
 * {@link getDateTimeFormat} for plain option literals the library writes itself: the same cache
 * entry, without the option inspection a caller-owned bag needs.
 */
export function getPlainDateTimeFormat(
  locale: string,
  options?: Readonly<Intl.DateTimeFormatOptions>,
): Intl.DateTimeFormat {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(
    dateTimeFormatCache,
    plainCacheKey(safeLocale, options),
    () => new Intl.DateTimeFormat(safeLocale, options),
  );
}

const TIME_OF_DAY_OPTIONS: Readonly<Intl.DateTimeFormatOptions> = /* @__PURE__ */ Object.freeze({
  hour: 'numeric',
  minute: '2-digit',
});

/** Formats a locale-aware hour/minute clock time with the shared date-time formatter cache. */
export function formatTimeOfDay(date: Date, locale: string): string {
  return getPlainDateTimeFormat(locale, TIME_OF_DAY_OPTIONS).format(date);
}

/**
 * A shared `Intl.DisplayNames` for the given locale and options. Note the
 * `Intl.DisplayNames` constructor itself requires `options.type`, so omitting
 * the options throws the same `TypeError` a direct construction would.
 */
export function getDisplayNames(locale: string, options?: Intl.DisplayNamesOptions): Intl.DisplayNames {
  return getFormatter(
    locale,
    options,
    displayNamesCache,
    displayNamesOptions,
    (safeLocale, captured) => new Intl.DisplayNames([safeLocale], captured as Intl.DisplayNamesOptions),
  );
}

const MAX_NATIVE_NAME_ENTRIES = 1024;
let nativeNames: Map<string, string> | undefined;
let nativeNameMethod: unknown;
let nativeNameConstructor: unknown;

/**
 * The endonym of a BCP-47 language tag — the locale's name written in that locale itself
 * (`'fr'` -> `français`, `'pt-BR'` -> `português (Brasil)`), which is what a language switcher
 * should list so a reader who understands none of the current UI language can still find their own.
 *
 * Derived from `Intl.DisplayNames`, so no name table ships with the library and the result follows
 * the browser's own ICU data; the instance comes from the shared memoized cache, since a picker
 * renders one lookup per offered locale on every render pass. A tag with no display name resolves
 * to the tag itself, and so does a structurally invalid one — `Intl.DisplayNames` throws a
 * `RangeError` on those rather than falling back, and a language picker should degrade to showing
 * the raw tag rather than tearing down the render.
 */
export function languageNativeName(tag: string): string {
  try {
    const cache = (nativeNames ??= new Map());
    if (nativeNameMethod !== Intl.DisplayNames.prototype.of || nativeNameConstructor !== Intl.DisplayNames) {
      cache.clear();
      nativeNameMethod = Intl.DisplayNames.prototype.of;
      nativeNameConstructor = Intl.DisplayNames;
    }
    const cached = cache.get(tag);
    if (cached !== undefined) {
      if (cache.size >= MAX_NATIVE_NAME_ENTRIES) {
        cache.delete(tag);
        cache.set(tag, cached);
      }
      return cached;
    }
    const name = getDisplayNames(tag, { type: 'language' }).of(tag) ?? tag;
    cacheBounded(cache, tag, name, MAX_NATIVE_NAME_ENTRIES);
    return name;
  } catch {
    return tag;
  }
}

/** A shared `Intl.ListFormat` for the given locale and options. */
export function getListFormat(locale: string | undefined, options?: Intl.ListFormatOptions): Intl.ListFormat {
  return getFormatter(
    locale,
    options,
    listFormatCache,
    listOptions,
    (safeLocale, captured) => new Intl.ListFormat(safeLocale, captured),
  );
}

/**
 * {@link getListFormat} for plain option literals the library writes itself: the same cache entry,
 * without the option inspection a caller-owned bag needs.
 */
export function getPlainListFormat(locale: string, options?: Readonly<Intl.ListFormatOptions>): Intl.ListFormat {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(listFormatCache, plainCacheKey(safeLocale, options), () => new Intl.ListFormat(safeLocale, options));
}

/** Joins labels with library-owned options. A single label needs no separator in any locale. */
export function formatPlainList(
  locale: string,
  items: readonly string[],
  options?: Readonly<Intl.ListFormatOptions>,
): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0]!;
  return getPlainListFormat(locale, options).format(items);
}

/** A shared `Intl.RelativeTimeFormat` for the given locale and options. */
export function getRelativeTimeFormat(
  locale: string | undefined,
  options?: Intl.RelativeTimeFormatOptions,
): Intl.RelativeTimeFormat {
  return getFormatter(
    locale,
    options,
    relativeTimeFormatCache,
    relativeOptions,
    (safeLocale, captured) => new Intl.RelativeTimeFormat(safeLocale, captured),
  );
}

/** A shared `Intl.PluralRules` instance for the given locale and options. */
export function getPluralRules(locale: string | undefined, options?: Intl.PluralRulesOptions): Intl.PluralRules {
  return getFormatter(
    locale,
    options,
    pluralRulesCache,
    pluralOptions,
    (safeLocale, captured) => new Intl.PluralRules(safeLocale, captured),
  );
}

/** A shared `Intl.Collator` instance for the given locale and options. */
export function getCollator(locale: string | undefined, options?: Intl.CollatorOptions): Intl.Collator {
  return getFormatter(
    locale,
    options,
    collatorCache,
    collatorOptions,
    (safeLocale, captured) => new Intl.Collator(safeLocale, captured),
  );
}

/** A shared `Intl.Segmenter` instance for the given locale and options. */
export function getSegmenter(locale: string | undefined, options?: Intl.SegmenterOptions): Intl.Segmenter {
  return getFormatter(
    locale,
    options,
    segmenterCache,
    segmenterOptions,
    (safeLocale, captured) => new Intl.Segmenter(safeLocale, captured),
  );
}

interface DurationFormatter {
  format(duration: { days: number; hours: number; minutes: number; seconds: number }): string;
}

type DurationUnitStyle = NonNullable<Intl.NumberFormatOptions['unitDisplay']>;
const durationFormatCache = /* @__PURE__ */ createFormatterCache<DurationFormatter>();

/** Returns a shared duration formatter when the runtime implements Intl.DurationFormat. */
export function getDurationFormat(locale: string | undefined, style: DurationUnitStyle): DurationFormatter | undefined {
  const { DurationFormat } = Intl as typeof Intl & {
    DurationFormat?: new (locale: string, options: { style: DurationUnitStyle }) => DurationFormatter;
  };
  if (!DurationFormat) return undefined;
  const safeLocale = resolveIntlLocale(locale);
  return getCached(durationFormatCache, `${safeLocale}\u0000${style}`, () => new DurationFormat(safeLocale, { style }));
}
