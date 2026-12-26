import { isPlainDataRecord } from './data-descriptors.js';
import {
  encodeOptionValue,
  getCached,
  isCacheableLocale,
  resolveIntlLocale,
  type FormatterCache,
} from './intl-cache-core.js';

/** Per formatter kind: the most recent lookups' `[locale, key, value, ...]` entries and results,
 *  newest first. Keeps enough slots for multi-column tables and dashboards alternating across
 *  distinct column formats without evicting hot shapes. */
const recentLookups = /* @__PURE__ */ new Map<object, Array<[readonly unknown[], unknown]>>();
const RECENT_LOOKUPS_PER_KIND = 16;

export interface OptionVocabulary {
  readonly keys: readonly string[];
  readonly keySet: ReadonlySet<string>;
}

function optionVocabulary(keys: readonly string[]): OptionVocabulary {
  return { keys, keySet: new Set(keys) };
}

// Keep each family's full option vocabulary in sorted lexicographical order so captured entry
// lists match `plainCacheKey()` directly without sorting or `JSON.stringify()`. Native
// constructors read supported option names, including inherited/non-enumerable properties,
// rather than enumerating the supplied object.
export const numberOptions = /* @__PURE__ */ optionVocabulary([
  'compactDisplay', 'currency', 'currencyDisplay', 'currencySign', 'localeMatcher',
  'maximumFractionDigits', 'maximumSignificantDigits', 'minimumFractionDigits',
  'minimumIntegerDigits', 'minimumSignificantDigits', 'notation', 'numberingSystem',
  'roundingIncrement', 'roundingMode', 'roundingPriority', 'signDisplay', 'style',
  'trailingZeroDisplay', 'unit', 'unitDisplay', 'useGrouping',
]);
export const dateOptions = /* @__PURE__ */ optionVocabulary([
  'calendar', 'dateStyle', 'day', 'dayPeriod', 'era', 'formatMatcher', 'fractionalSecondDigits',
  'hour', 'hour12', 'hourCycle', 'localeMatcher', 'minute', 'month', 'numberingSystem', 'second',
  'timeStyle', 'timeZone', 'timeZoneName', 'weekday', 'year',
]);
export const pluralOptions = /* @__PURE__ */ optionVocabulary([
  'compactDisplay', 'localeMatcher', 'maximumFractionDigits', 'maximumSignificantDigits',
  'minimumFractionDigits', 'minimumIntegerDigits', 'minimumSignificantDigits', 'notation',
  'roundingIncrement', 'roundingMode', 'roundingPriority', 'trailingZeroDisplay', 'type',
]);
export const collatorOptions = /* @__PURE__ */ optionVocabulary([
  'caseFirst', 'collation', 'ignorePunctuation', 'localeMatcher', 'numeric', 'sensitivity',
  'usage',
]);
export const displayNamesOptions = /* @__PURE__ */ optionVocabulary([
  'fallback', 'languageDisplay', 'localeMatcher', 'style', 'type',
]);
export const listOptions = /* @__PURE__ */ optionVocabulary(['localeMatcher', 'style', 'type']);
export const relativeOptions = /* @__PURE__ */ optionVocabulary([
  'localeMatcher', 'numberingSystem', 'numeric', 'style',
]);
export const segmenterOptions = /* @__PURE__ */ optionVocabulary(['granularity', 'localeMatcher']);

interface CapturedFormatterOptions {
  readonly options: object | undefined;
  readonly entries?: readonly unknown[];
}

function isCacheableOptionValue(value: unknown): boolean {
  return value === null || value === undefined ||
    typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value));
}

function sameCapturedEntries(a: readonly unknown[], b: readonly unknown[]): boolean {
  const length = a.length;
  if (length !== b.length) return false;
  for (let index = 0; index < length; index += 1) {
    if (!Object.is(a[index], b[index])) return false;
  }
  return true;
}

/**
 * Builds a canonical delimited cache key directly from pre-sorted `[locale, key, value, ...]`
 * captured entries, avoiding `Object.keys().sort()` and `JSON.stringify()`.
 */
function entriesCacheKey(entries: readonly unknown[]): string {
  let key = entries[0] as string;
  for (let index = 1; index < entries.length; index += 2) {
    key += `\u0000${entries[index] as string}=${encodeOptionValue(entries[index + 1])}`;
  }
  return key;
}

/** What a frozen option bag was found to hold: it cannot change, so it is inspected once. */
const frozenOptions = /* @__PURE__ */ new WeakMap<object, WeakMap<OptionVocabulary, readonly unknown[]>>();

/** Capture values once so both the key and constructor see the same options. Descriptor checks
 * only choose the native accessor path; descriptors are never a substitute for property reads,
 * since a proxy may expose a different value. Coercible values are handed to Intl without caching. */
function captureFormatterOptions(
  locale: string,
  options: object,
  vocabulary: OptionVocabulary,
): CapturedFormatterOptions {
  const known = frozenOptions.get(options)?.get(vocabulary);
  if (known) return { options: undefined, entries: [locale, ...known] };
  const captured = inspectFormatterOptions(locale, options, vocabulary);
  if (captured.entries && Object.isFrozen(options) && Object.getPrototypeOf(options) === Object.prototype) {
    let byVocabulary = frozenOptions.get(options);
    if (!byVocabulary) frozenOptions.set(options, (byVocabulary = new WeakMap()));
    byVocabulary.set(vocabulary, captured.entries.slice(1));
  }
  return captured;
}

function inspectFormatterOptions(
  locale: string,
  options: object,
  vocabulary: OptionVocabulary,
): CapturedFormatterOptions {
  if (options === null || typeof options !== 'object') return { options };
  const { keys, keySet } = vocabulary;
  let prototype: object | null;
  try {
    prototype = Object.getPrototypeOf(options);
    // A plain bag from another realm (an iframe's) is as cacheable as a local one.
    if (prototype !== null && prototype !== Object.prototype && !isPlainDataRecord(options)) return { options };
    // Inspect only own option descriptors (typically 1-2 keys) instead of calling
    // getOwnPropertyDescriptor for every key in the family vocabulary.
    const ownNames = Object.getOwnPropertyNames(options);
    if (ownNames.length <= keys.length) {
      for (let index = 0; index < ownNames.length; index += 1) {
        const key = ownNames[index]!;
        if (!keySet.has(key)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(options, key);
        if (descriptor && (!Object.hasOwn(descriptor, 'value') ||
          !isCacheableOptionValue(descriptor.value))) return { options };
      }
    } else {
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index]!;
        const descriptor = Object.getOwnPropertyDescriptor(options, key);
        if (descriptor && (!Object.hasOwn(descriptor, 'value') ||
          !isCacheableOptionValue(descriptor.value))) return { options };
      }
    }
    if (prototype !== null) {
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index]!;
        if (!(key in prototype)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
        if (descriptor && (!Object.hasOwn(descriptor, 'value') ||
          !isCacheableOptionValue(descriptor.value)) && !Object.hasOwn(options, key)) {
          return { options };
        }
      }
    }
  } catch {
    // A proxy may reject reflection while still allowing the constructor's ordinary reads.
    return { options };
  }
  const entries: unknown[] = [locale];
  let uncacheable: Record<string, unknown> | undefined;
  const record = options as Record<string, unknown>;
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]!;
    const value: unknown = record[key];
    if (value === undefined) continue;
    if (!isCacheableOptionValue(value)) {
      if (!uncacheable) {
        uncacheable = Object.create(null) as Record<string, unknown>;
        for (let entryIndex = 1; entryIndex < entries.length; entryIndex += 2) {
          uncacheable[entries[entryIndex] as string] = entries[entryIndex + 1];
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

export function getFormatter<T>(
  locale: string | undefined,
  options: object | undefined,
  cache: FormatterCache<T>,
  vocabulary: OptionVocabulary,
  create: (safeLocale: string, capturedOptions: object | undefined) => T,
  shared = true,
): T {
  const safeLocale = resolveIntlLocale(locale);
  if (options === undefined) {
    return shared
      ? getCached(cache, safeLocale, () => create(safeLocale, undefined))
      : create(safeLocale, undefined);
  }
  // Per-row template loops repeat lookups with fresh but equal options literals. Comparing
  // captured entries against recent lookups (by content, so a reused options object mutated in
  // between is still re-resolved) skips key construction, materialization, and LRU refresh.
  const captured = captureFormatterOptions(safeLocale, options, vocabulary);
  const entries = captured.entries;
  if (!entries) return create(safeLocale, captured.options);
  if (!shared) return create(safeLocale, materializeCapturedOptions(entries));
  // An oversized locale is never kept as a key, so it skips the recent lookups as well.
  if (!isCacheableLocale(safeLocale)) return create(safeLocale, materializeCapturedOptions(entries));
  let recent = recentLookups.get(cache);
  if (!recent) recentLookups.set(cache, (recent = []));
  for (let index = 0; index < recent.length; index += 1) {
    const hit = recent[index]!;
    if (sameCapturedEntries(hit[0], entries)) {
      // Most recently used first, shifted in place without temporary array allocation.
      if (index > 0) {
        for (let shift = index; shift > 0; shift -= 1) recent[shift] = recent[shift - 1]!;
        recent[0] = hit;
      }
      return hit[1] as T;
    }
  }
  const value = getCached(cache, entriesCacheKey(entries), () => create(safeLocale, materializeCapturedOptions(entries)));
  recent.unshift([entries, value]);
  if (recent.length > RECENT_LOOKUPS_PER_KIND) recent.length = RECENT_LOOKUPS_PER_KIND;
  return value;
}
