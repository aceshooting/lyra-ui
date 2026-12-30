/** Entries that each locale and formatter table keeps, and the default of `cacheBounded()`. */
const MAX_ENTRIES = 256;
/** Longer author input still resolves, but is not retained as a cache key. */
export const MAX_CACHEABLE_LOCALE_LENGTH = 512;

/** Reads an entry. At capacity it becomes the newest one, so the oldest key is the least recently
 *  used; below capacity the map is left alone. */
export function getBounded<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value !== undefined && cache.size >= MAX_ENTRIES) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

/** Stores an entry as the newest one, evicting only the single oldest key when at capacity. */
export function cacheBounded<K, V>(cache: Map<K, V>, key: K, value: V, limit = MAX_ENTRIES): void {
  if (!cache.delete(key) && cache.size >= limit) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
}
