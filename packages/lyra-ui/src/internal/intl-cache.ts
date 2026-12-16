import { canonicalizeLocaleTag } from './locale-tag.js';
import { isPlainDataRecord } from './data-descriptors.js';
/**
 * Shared memoized `Intl` formatter factories. Constructing an
 * `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.DisplayNames` / `Intl.ListFormat` /
 * `Intl.RelativeTimeFormat` / `Intl.PluralRules` / `Intl.Collator` / `Intl.Segmenter` performs an ICU locale-data
 * lookup that is orders of magnitude slower than reusing an existing
 * instance, and per-row template loops (table cells, chart points, feed
 * entries) would otherwise pay that cost once per row on every render pass.
 * Primitive option values share one instance per locale + options pair across components on the
 * page. Ordinary option bags are read into a bounded snapshot, including hidden and inherited
 * values. Accessor and custom-prototype bags pass directly to Intl. Proxy-backed data options
 * are supported by value; arbitrary proxy trap ordering is not part of the cache contract.
 *
 * Each kind keeps at most {@link MAX_ENTRIES_PER_KIND} entries, evicting the
 * least recently used beyond that, so pages that churn through many locales
 * or option shapes cannot grow the caches without bound.
 */

const MAX_ENTRIES_PER_KIND = 64;
/** Longer author input still resolves, but is not retained as a cache key. */
const MAX_CACHEABLE_LOCALE_LENGTH = 512;

/** Whether a canonical locale is short enough to keep as (part of) a cache key. */
export function isCacheableLocale(locale: string): boolean {
  return locale.length <= MAX_CACHEABLE_LOCALE_LENGTH;
}

const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();
const displayNamesCache = new Map<string, Intl.DisplayNames>();
const listFormatCache = new Map<string, Intl.ListFormat>();
const relativeTimeFormatCache = new Map<string, Intl.RelativeTimeFormat>();
const pluralRulesCache = new Map<string, Intl.PluralRules>();
const collatorCache = new Map<string, Intl.Collator>();
const segmenterCache = new Map<string, Intl.Segmenter>();
const resolvedLocaleCache = new Map<string, string>();

/**
 * Converts an author-supplied locale into the canonical, structurally valid tag used at every
 * `Intl` boundary. Message lookup deliberately does not use this function: synthetic catalog
 * keys such as `x-test` must remain addressable even though ECMA-402 formatters reject them.
 *
 * Browsers and translation tools sometimes produce underscore tags (`en_US`) or the sentinel
 * `auto`; arbitrary `lang`/`locale` attributes can also be malformed. Underscores are normalized
 * before validation, while an empty, sentinel, synthetic, or malformed tag falls back to English
 * instead of turning an ordinary component render into a `RangeError`. The undetermined language
 * (`und`, `und-Latn`) falls back too: `Intl` would format it in the host's default locale, which
 * differs between machines.
 */
export function resolveIntlLocale(locale: string | undefined): string {
  const raw = locale?.trim() ?? '';
  const cached = resolvedLocaleCache.get(raw);
  if (cached !== undefined) return cached;

  const normalized = raw.replaceAll('_', '-');
  let resolved = 'en';
  if (normalized && normalized.toLowerCase() !== 'auto') {
    try {
      const canonical = canonicalizeLocaleTag(normalized);
      if (canonical !== 'und' && !canonical.startsWith('und-')) resolved = canonical;
    } catch {
      // Author-supplied locale values are not trusted formatter input.
    }
  }

  if (!isCacheableLocale(raw)) return resolved;
  if (resolvedLocaleCache.size >= MAX_ENTRIES_PER_KIND) resolvedLocaleCache.clear();
  resolvedLocaleCache.set(raw, resolved);
  return resolved;
}

/**
 * Builds a stable cache key: `Intl` options bags are flat objects, so
 * serializing with a sorted key list makes `{ a, b }` and `{ b, a }` collide
 * on the same entry regardless of property insertion order. An `undefined`
 * locale is already canonicalized by {@link resolveIntlLocale}, so equivalent spellings share a
 * cache entry and malformed author input can never reach a formatter constructor.
 */
function cacheKey(locale: string, options?: object): string {
  const localeKey = locale;
  if (!options) return localeKey;
  return `${localeKey}\u0000${JSON.stringify(options, Object.keys(options).sort())}`;
}

/**
 * Map iteration order is insertion order, so refreshing an entry on every hit
 * (delete + re-set) keeps the first key the least recently used one — that is
 * the entry evicted when the cache is full.
 */
function getCached<T>(cache: Map<string, T>, key: string, create: () => T): T {
  const existing = cache.get(key);
  if (existing !== undefined) {
    cache.delete(key);
    cache.set(key, existing);
    return existing;
  }
  // Every key starts with its locale; only an unusually long key is worth splitting to measure it.
  if (key.length > MAX_CACHEABLE_LOCALE_LENGTH && !isCacheableLocale(key.split('\u0000', 1)[0]!)) return create();
  if (cache.size >= MAX_ENTRIES_PER_KIND) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  const created = create();
  cache.set(key, created);
  return created;
}

/** Per formatter kind: the most recent lookups' `[locale, key, value, ...]` entries and results,
 *  newest first. Several entries, so callers that alternate (a table formatting two columns) still
 *  hit. */
const recentLookups = new Map<object, Array<[readonly unknown[], unknown]>>();
const RECENT_LOOKUPS_PER_KIND = 4;

// Keep each family's full option vocabulary: native constructors read supported option names,
// including inherited/non-enumerable properties, rather than enumerating the supplied object.
const numberOptions = [
  'localeMatcher', 'numberingSystem', 'style', 'currency', 'currencyDisplay', 'currencySign',
  'unit', 'unitDisplay', 'notation', 'minimumIntegerDigits', 'minimumFractionDigits',
  'maximumFractionDigits', 'minimumSignificantDigits', 'maximumSignificantDigits',
  'roundingIncrement', 'roundingMode', 'roundingPriority', 'trailingZeroDisplay', 'compactDisplay',
  'useGrouping', 'signDisplay',
] as const;
const dateOptions = [
  'localeMatcher', 'calendar', 'numberingSystem', 'hour12', 'hourCycle', 'timeZone', 'weekday',
  'era', 'year', 'month', 'day', 'dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits',
  'timeZoneName', 'formatMatcher', 'dateStyle', 'timeStyle',
] as const;
const pluralOptions = [
  'localeMatcher', 'type', 'notation', 'compactDisplay', 'minimumIntegerDigits',
  'minimumFractionDigits', 'maximumFractionDigits', 'minimumSignificantDigits',
  'maximumSignificantDigits', 'roundingIncrement', 'roundingMode', 'roundingPriority',
  'trailingZeroDisplay',
] as const;
const collatorOptions = [
  'usage', 'localeMatcher', 'collation', 'numeric', 'caseFirst', 'sensitivity', 'ignorePunctuation',
] as const;
const displayNamesOptions = ['localeMatcher', 'style', 'type', 'fallback', 'languageDisplay'] as const;
const listOptions = ['localeMatcher', 'type', 'style'] as const;
const relativeOptions = ['localeMatcher', 'numberingSystem', 'style', 'numeric'] as const;
const segmenterOptions = ['localeMatcher', 'granularity'] as const;

interface CapturedFormatterOptions {
  readonly options: object | undefined;
  readonly entries?: readonly unknown[];
}

function isCacheableOptionValue(value: unknown): boolean {
  return value === null || value === undefined ||
    typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value));
}

/** Capture values once so both the key and constructor see the same options. Descriptor checks
 * only choose the native accessor path; descriptors are never a substitute for property reads,
 * since a proxy may expose a different value. Coercible values are handed to Intl without caching. */
function captureFormatterOptions(
  locale: string,
  options: object,
  keys: readonly string[],
): CapturedFormatterOptions {
  if (options === null || typeof options !== 'object') return { options };
  try {
    const prototype = Object.getPrototypeOf(options);
    // A plain bag from another realm (an iframe's) is as cacheable as a local one.
    if (prototype !== null && prototype !== Object.prototype && !isPlainDataRecord(options)) return { options };
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(options, key) ??
        (prototype !== null && key in prototype ? Object.getOwnPropertyDescriptor(prototype, key) : undefined);
      if (descriptor && (!Object.hasOwn(descriptor, 'value') ||
        !isCacheableOptionValue(descriptor.value))) return { options };
    }
  } catch {
    // A proxy may reject reflection while still allowing the constructor's ordinary reads.
    return { options };
  }
  const entries: unknown[] = [locale];
  let uncacheable: Record<string, unknown> | undefined;
  const record = options as Record<string, unknown>;
  for (const key of keys) {
    const value: unknown = record[key];
    if (value === undefined) continue;
    if (!isCacheableOptionValue(value)) {
      if (!uncacheable) {
        uncacheable = Object.create(null) as Record<string, unknown>;
        for (let index = 1; index < entries.length; index += 2) {
          uncacheable[entries[index] as string] = entries[index + 1];
        }
      }
      uncacheable[key] = value;
      continue;
    }
    if (uncacheable) uncacheable[key] = value;
    else entries.push(key, value);
  }
  return uncacheable ? { options: uncacheable } : { options: undefined, entries };
}

function materializeCapturedOptions(entries: readonly unknown[]): object | undefined {
  if (entries.length <= 1) return undefined;
  const captured = Object.create(null) as Record<string, unknown>;
  for (let index = 1; index < entries.length; index += 2) {
    captured[entries[index] as string] = entries[index + 1];
  }
  return captured;
}

function getFormatter<T>(
  locale: string | undefined,
  options: object | undefined,
  cache: Map<string, T>,
  keys: readonly string[],
  create: (safeLocale: string, capturedOptions: object | undefined) => T,
  shared = true,
): T {
  const safeLocale = resolveIntlLocale(locale);
  if (options === undefined) {
    return shared
      ? getCached(cache, safeLocale, () => create(safeLocale, undefined))
      : create(safeLocale, undefined);
  }
  // Per-row template loops repeat one lookup with a fresh but equal options literal. Comparing
  // its entries with the previous lookup's (by content, so a reused options object mutated in
  // between is still re-resolved) skips materialization, sorted serialization, and LRU refresh.
  const captured = captureFormatterOptions(safeLocale, options, keys);
  const entries = captured.entries;
  if (!entries) return create(safeLocale, captured.options);
  if (!shared) return create(safeLocale, materializeCapturedOptions(entries));
  const capturedOptions = (): object | undefined => materializeCapturedOptions(entries);
  // An oversized locale is never kept as a key, so it skips the recent lookups as well.
  if (!isCacheableLocale(safeLocale)) return create(safeLocale, capturedOptions());
  let recent = recentLookups.get(cache);
  if (!recent) recentLookups.set(cache, (recent = []));
  for (let index = 0; index < recent.length; index++) {
    const hit = recent[index]!;
    const previous = hit[0];
    if (previous.length === entries.length && previous.every((entry, position) => Object.is(entry, entries[position]))) {
      // Most recently used first, so a cold lookup evicts the coldest entry, not a hot one.
      if (index > 0) {
        recent.splice(index, 1);
        recent.unshift(hit);
      }
      return hit[1] as T;
    }
  }
  const materialized = capturedOptions();
  const value = getCached(cache, cacheKey(safeLocale, materialized), () => create(safeLocale, materialized));
  recent.unshift([entries, value]);
  if (recent.length > RECENT_LOOKUPS_PER_KIND) recent.length = RECENT_LOOKUPS_PER_KIND;
  return value;
}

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

const messageNumberOptions = Object.assign(Object.create(null) as Intl.NumberFormatOptions, {
  maximumFractionDigits: 20,
  useGrouping: false,
});
const messageNumberKey = cacheKey('', messageNumberOptions);

/** Numeric message substitution uses one fixed option set across all callers. */
export function getMessageNumberFormat(locale: string): Intl.NumberFormat {
  const safeLocale = resolveIntlLocale(locale);
  return getCached(numberFormatCache, safeLocale + messageNumberKey,
    () => new Intl.NumberFormat(safeLocale, messageNumberOptions));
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

/** Formats a locale-aware hour/minute clock time with the shared date-time formatter cache. */
export function formatTimeOfDay(date: Date, locale: string): string {
  return getDateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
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
const durationFormatCache = new Map<string, DurationFormatter>();

/** Returns a shared duration formatter when the runtime implements Intl.DurationFormat. */
export function getDurationFormat(locale: string | undefined, style: DurationUnitStyle): DurationFormatter | undefined {
  const { DurationFormat } = Intl as typeof Intl & {
    DurationFormat?: new (locale: string, options: { style: DurationUnitStyle }) => DurationFormatter;
  };
  if (!DurationFormat) return undefined;
  const safeLocale = resolveIntlLocale(locale);
  return getCached(durationFormatCache, cacheKey(safeLocale, { style }), () => new DurationFormat(safeLocale, { style }));
}
