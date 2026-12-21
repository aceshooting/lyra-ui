import { getCollectionDateTime } from './collection-snapshot.js';
import { isPlainDataRecord } from './data-descriptors.js';

/**
 * Whether two owned collection snapshots hold the same data. Arrays, plain records and dates compare
 * by value, everything else by identity. Two places that share one object only match two places that
 * share one, because event payloads expose the difference. The ownership boundary has already bounded
 * both sides, so the walk needs no limit of its own.
 */
export function sameSnapshot(left: unknown, right: unknown): boolean {
  const pending: [unknown, unknown][] = [[left, right]];
  const seen = new WeakMap<object, object>();
  const seenRight = new WeakSet<object>();
  while (pending.length > 0) {
    const [a, b] = pending.pop()!;
    if (Object.is(a, b)) continue;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const paired = seen.get(a);
    if (paired) {
      if (paired !== b) return false;
      continue;
    }
    if (seenRight.has(b)) return false;
    seen.set(a, b);
    seenRight.add(b);
    if (Array.isArray(a)) {
      if (a.length !== (b as unknown[]).length) return false;
    } else if (!isPlainDataRecord(a) || !isPlainDataRecord(b)) {
      const time = getCollectionDateTime(a);
      if (time === undefined || !Object.is(time, getCollectionDateTime(b))) return false;
      continue;
    }
    let aKeys: string[];
    let bKeys: string[];
    try {
      aKeys = Object.keys(a);
      bKeys = Object.keys(b);
    } catch {
      return false;
    }
    if (aKeys.length !== bKeys.length) return false;
    for (const key of aKeys) {
      let aField: PropertyDescriptor | undefined;
      let bField: PropertyDescriptor | undefined;
      try {
        aField = Object.getOwnPropertyDescriptor(a, key);
        bField = Object.getOwnPropertyDescriptor(b, key);
      } catch {
        return false;
      }
      // A Map or Set snapshot keeps its entries behind accessors, so it never compares equal here.
      if (!aField || !bField || !Object.hasOwn(aField, 'value') || !Object.hasOwn(bField, 'value')) return false;
      pending.push([aField.value, bField.value]);
    }
  }
  return true;
}

/**
 * Returns `previous` while it holds the same data as `next`, otherwise `next`. The ownership boundary
 * copies every nested record whenever a host assigns a new array, so without this a child that
 * compares properties by identity starts over for items that did not change.
 */
export function reuseSnapshot<T>(previous: T | undefined, next: T): T {
  return previous !== undefined && sameSnapshot(previous, next) ? previous : next;
}
