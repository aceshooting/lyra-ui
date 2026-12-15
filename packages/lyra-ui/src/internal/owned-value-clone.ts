/**
 * Deeply clones a value already produced by `snapshotProviderValue()` into independent
 * arrays and null-prototype records.
 */
export function cloneOwnedValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => cloneOwnedValue(item)) as unknown as T;
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, entry] of Object.entries(value)) {
    copy[key] = cloneOwnedValue(entry);
  }
  return copy as T;
}
