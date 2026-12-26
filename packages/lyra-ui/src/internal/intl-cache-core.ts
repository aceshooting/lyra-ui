import { canonicalizeLocaleTag } from './locale-tag.js';

/** Maximum entries kept per cached Intl formatter kind and resolved-locale table. */
export const MAX_ENTRIES_PER_KIND = 256;
/** Longer author input still resolves, but is not retained as a cache key. */
export const MAX_CACHEABLE_LOCALE_LENGTH = 512;

/** Whether a canonical locale is short enough to keep as (part of) a cache key. */
export function isCacheableLocale(locale: string): boolean {
  return locale.length <= MAX_CACHEABLE_LOCALE_LENGTH;
}

export interface FormatterCache<T> {
  readonly entries: Map<string, T>;
  lastKey: string | undefined;
  lastValue: T | undefined;
}

export function createFormatterCache<T>(): FormatterCache<T> {
  return { entries: new Map(), lastKey: undefined, lastValue: undefined };
}

const resolvedLocaleCache = /* @__PURE__ */ new Map<string, string>();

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
  if (cached !== undefined) {
    if (resolvedLocaleCache.size >= MAX_ENTRIES_PER_KIND) {
      resolvedLocaleCache.delete(raw);
      resolvedLocaleCache.set(raw, cached);
    }
    return cached;
  }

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
  if (resolvedLocaleCache.size >= MAX_ENTRIES_PER_KIND) {
    const oldest = resolvedLocaleCache.keys().next().value;
    if (oldest !== undefined) resolvedLocaleCache.delete(oldest);
  }
  resolvedLocaleCache.set(raw, resolved);
  return resolved;
}

/** Encodes one primitive cacheable option value without colliding across types or delimiters. */
export function encodeOptionValue(value: unknown): string {
  if (typeof value === 'string') return `s${value.length}:${value}`;
  if (typeof value === 'number') return `n${Object.is(value, -0) ? '0' : value}`;
  if (typeof value === 'boolean') return value ? 'b1' : 'b0';
  return 'l';
}

/**
 * Builds the identical canonical delimited cache key for a trusted plain options literal, sorting
 * only when more than one option is defined so `{ a, b }` and `{ b, a }` share one cache entry
 * with captured option-bag keys.
 */
export function plainCacheKey(locale: string, options?: object): string {
  if (!options) return locale;
  const record = options as Record<string, unknown>;
  const keys = Object.keys(record);
  const count = keys.length;
  if (count === 0) return locale;
  if (count === 1) {
    const name = keys[0]!;
    const value = record[name];
    return value === undefined ? locale : `${locale}\u0000${name}=${encodeOptionValue(value)}`;
  }
  keys.sort();
  let key = locale;
  for (let index = 0; index < count; index += 1) {
    const name = keys[index]!;
    const value = record[name];
    if (value !== undefined) key += `\u0000${name}=${encodeOptionValue(value)}`;
  }
  return key;
}

/**
 * Map iteration order is insertion order, so refreshing an entry at capacity
 * (delete + re-set) keeps the first key the least recently used one — that is
 * the entry evicted when the cache is full. A 1-slot last-hit cache and
 * skipping LRU churn while below capacity avoid redundant Map mutations on
 * hot per-row loops.
 */
export function getCached<T>(cache: FormatterCache<T>, key: string, create: () => T): T {
  if (cache.lastKey === key) return cache.lastValue!;
  const { entries } = cache;
  const existing = entries.get(key);
  if (existing !== undefined) {
    if (entries.size >= MAX_ENTRIES_PER_KIND) {
      entries.delete(key);
      entries.set(key, existing);
    }
    cache.lastKey = key;
    cache.lastValue = existing;
    return existing;
  }
  // Every key starts with its locale; only an unusually long key is worth splitting to measure it.
  if (key.length > MAX_CACHEABLE_LOCALE_LENGTH && !isCacheableLocale(key.split('\u0000', 1)[0]!)) return create();
  if (entries.size >= MAX_ENTRIES_PER_KIND) {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  const created = create();
  entries.set(key, created);
  cache.lastKey = key;
  cache.lastValue = created;
  return created;
}
