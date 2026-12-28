import type { RetrievalChunk } from '../../ai/types.js';
import {
  appendIdentity,
  canonicalIdentityList,
  firstByIdentity,
  isNonBlankIdentity,
} from '../../internal/collection-identity.js';
import { isSafeNonArrayObject } from '../../internal/object-guards.js';
import { readOwnDataValue } from '../../internal/data-descriptors.js';

export { appendIdentity, canonicalIdentityList, isNonBlankIdentity };

/** Runtime boundary for public collection rows before a renderer dereferences their fields. */
export const isRecord = isSafeNonArrayObject;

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
