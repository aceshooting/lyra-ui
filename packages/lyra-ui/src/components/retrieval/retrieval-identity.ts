import type { RetrievalChunk } from '../../ai/types.js';
import { firstByIdentity } from '../../internal/collection-identity.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../internal/object-guards.js';
import { readOwnDataValue } from '../../internal/data-descriptors.js';

/** Runtime boundary for public collection rows before a renderer dereferences their fields. */
export const isRecord = isSafeNonArrayObject;

/** Identity validation shared by retrieval views with keyed public data. Validation trims only
 * to decide whether an identity is blank; retained spelling remains byte-for-byte unchanged. */
export function isNonBlankIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Runtime boundary for retrieval rows before any renderer dereferences their nested source.
 *  Fields are read as own data only, so an accessor, a throwing getter or a hostile proxy makes
 *  the row invalid instead of running caller code or throwing into a render. */
export function isValidRetrievalChunk(value: unknown): value is RetrievalChunk {
  // isRecord() and readOwnDataValue() each contain a hostile proxy's traps, so nothing here throws.
  if (!isRecord(value)) return false;
  const source = readOwnDataValue(value, 'source');
  if (!isRecord(source)) return false;
  return (
    isNonBlankIdentity(readOwnDataValue(value, 'id')) &&
    typeof readOwnDataValue(value, 'text') === 'string' &&
    typeof readOwnDataValue(value, 'score') === 'number' &&
    isNonBlankIdentity(readOwnDataValue(source, 'id')) &&
    typeof readOwnDataValue(source, 'name') === 'string'
  );
}

/** Keeps the first row for every nonblank identity without mutating the input collection. */
export const firstByRetrievalIdentity: typeof firstByIdentity = firstByIdentity;

/** The one projection every non-array (or revoked-proxy) input shares, so it caches nothing. */
const EMPTY_IDENTITY_LIST: readonly string[] = Object.freeze([]);

const canonicalIdentityLists = new WeakMap<
  readonly unknown[],
  readonly string[]
>();

/** Bounded public identifier arrays are stable frozen snapshots after assignment. Cache their
 * first-wins nonblank projection so render, lookup, and event paths share one exact sequence. */
export function canonicalIdentityList(
  values: readonly unknown[]
): readonly string[] {
  if (!isRuntimeArray(values)) return EMPTY_IDENTITY_LIST;
  // The identity filter below keeps only nonblank strings.
  const source = values as readonly string[];
  const cached = canonicalIdentityLists.get(source);
  if (cached) return cached;
  const projected = Object.freeze(
    firstByRetrievalIdentity(source, (value) => value)
  );
  canonicalIdentityLists.set(source, projected);
  return projected;
}
