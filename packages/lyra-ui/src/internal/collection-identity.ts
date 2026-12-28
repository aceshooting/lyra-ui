import { PUBLIC_COLLECTION_ENTRY_LIMIT } from './collection-policy.js';
import { isRuntimeArray } from './object-guards.js';

/** Identity validation shared by keyed public collections. Validation trims only to decide whether
 *  an identity is blank; retained spelling remains byte-for-byte unchanged. */
export function isNonBlankIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Keep the first row for each nonblank string identity without rewriting its spelling. A bad
 * identity reader or non-array runtime input cannot hide valid neighboring rows. */
export function firstByIdentity<T>(items: readonly T[], identity: (item: T) => unknown): T[] {
  const projected: T[] = [];
  const seen = new Set<string>();
  for (const item of isRuntimeArray(items) ? items : []) {
    let key: unknown;
    try {
      key = identity(item);
    } catch {
      continue;
    }
    if (!isNonBlankIdentity(key) || seen.has(key)) continue;
    seen.add(key);
    projected.push(item);
  }
  return projected;
}

const memoized = new WeakMap<readonly unknown[], WeakMap<object, readonly unknown[]>>();

/** {@link firstByIdentity} memoized per source array identity and (hoisted) `identity` function,
 * so a projection is recomputed only when the assigned array or the reader changes. The cache
 * assumes the array is replaced, not mutated in place. The shared projection is frozen, so no
 * caller can corrupt what the next caller with the same inputs receives. */
export function firstByIdentityMemo<T>(items: readonly T[], identity: (item: T) => unknown): readonly T[] {
  if (!isRuntimeArray(items)) return firstByIdentity(items, identity);
  let byIdentity = memoized.get(items);
  if (!byIdentity) memoized.set(items, (byIdentity = new WeakMap()));
  let projected = byIdentity.get(identity) as readonly T[] | undefined;
  if (!projected) byIdentity.set(identity, (projected = Object.freeze(firstByIdentity(items, identity))));
  return projected;
}

/** The one projection every non-array (or revoked-proxy) input shares, so it caches nothing. */
const EMPTY_IDENTITY_LIST: readonly string[] = Object.freeze([]);

const canonicalIdentityLists = new WeakMap<readonly unknown[], readonly string[]>();

/** Bounded public identifier arrays are stable frozen snapshots after assignment. Cache their
 * first-wins nonblank projection so render, lookup, and event paths share one exact sequence. */
export function canonicalIdentityList(values: readonly unknown[]): readonly string[] {
  if (!isRuntimeArray(values)) return EMPTY_IDENTITY_LIST;
  // The identity filter below keeps only nonblank strings.
  const source = values as readonly string[];
  const cached = canonicalIdentityLists.get(source);
  if (cached) return cached;
  const projected = Object.freeze(firstByIdentity(source, (value) => value));
  canonicalIdentityLists.set(source, projected);
  return projected;
}

/** `ids` with the new `id` at its end, within the entry limit of a public collection. A full list
 *  gives up its oldest id that names none of `items`, so what the user just did is never the entry
 *  the boundary drops. `items` obey the same limit, so such an id always exists. */
export function appendIdentity<T>(ids: readonly string[], id: string, items: readonly T[], identity: (item: T) => unknown): string[] {
  const next = [...ids, id];
  if (next.length <= PUBLIC_COLLECTION_ENTRY_LIMIT) return next;
  const shown = new Set(isRuntimeArray(items) ? items.map(identity) : []);
  next.splice(next.findIndex((entry) => entry !== id && !shown.has(entry)), 1);
  return next;
}
