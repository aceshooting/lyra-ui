/** Stable `repeat()` keys for records whose own identity may repeat: the first record with an
 *  identity keeps it verbatim and each later duplicate gets an occurrence suffix, so every key is
 *  unique while a reorder still moves each record's DOM (and any focus inside it) with the record. */
export function occurrenceKeys<T>(items: Iterable<T>, keyOf: (item: T) => string): string[] {
  const seen = new Map<string, number>();
  const used = new Set<string>();
  const keys: string[] = [];
  for (const item of items) {
    const base = keyOf(item);
    let count = seen.get(base) ?? 0;
    let key = count === 0 ? base : `${base}\u0000${count}`;
    while (used.has(key)) {
      count += 1;
      key = `${base}\u0000${count}`;
    }
    seen.set(base, count + 1);
    used.add(key);
    keys.push(key);
  }
  return keys;
}
