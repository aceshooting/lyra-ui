import { finiteCount } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { LyraVirtualListGroup, LyraVirtualListIndexedSource, LyraVirtualListSource } from './virtual-list-types.js';

// Guards caller-owned indexed sources and compares group input.

/** Structural (not referential) equality for `groups` -- the shared collection-ownership
 *  boundary always clones every assignment into a fresh frozen array/objects (see
 *  `snapshotPublicCollection`), so a plain `!==` `hasChanged` treats a composing parent's
 *  fresh-but-content-identical re-render (a common, otherwise-harmless Lit rebinding pattern) as
 *  a real groups change, discarding every measured sticky/group-marker height for no reason.
 *  `LyraVirtualListGroup`'s shape is small and entirely primitive fields, so a shallow
 *  per-entry compare is cheap relative to the O(n) recompute + measurement-cache loss it avoids. */
export function virtualListGroupsChanged(
  value: unknown,
  oldValue: unknown
): boolean {
  if (value === oldValue) return false;
  if (value == null || oldValue == null) return true;
  // A non-array, a hole or a non-object entry has no fields to compare; treat it as a change and
  // let the normalizer ignore it, rather than throwing out of a property setter.
  if (!isRuntimeArray(value) || !isRuntimeArray(oldValue)) return true;
  try {
    if (value.length !== oldValue.length) return true;
    for (let index = 0; index < value.length; index += 1) {
      const a: unknown = value[index];
      const b: unknown = oldValue[index];
      if (a === b && (Object.hasOwn(value, index) === Object.hasOwn(oldValue, index))) continue;
      if (!isGroupRecord(a) || !isGroupRecord(b)) return true;
      if (a.key !== b.key || a.label !== b.label || a.startIndex !== b.startIndex) return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isGroupRecord(value: unknown): value is LyraVirtualListGroup {
  return typeof value === 'object' && value !== null;
}

export const EMPTY_ITEMS: readonly never[] = Object.freeze([]);

/** Reads `name` off a caller-supplied indexed source and calls it when it is callable. A missing,
 *  non-callable or throwing member (or a revoked proxy) yields `undefined`, never an exception. */
function callSourceMember(source: object, name: 'itemAt' | 'keyAt' | 'indexOfKey', argument: unknown): unknown {
  try {
    const member: unknown = Reflect.get(source, name);
    return typeof member === 'function' ? Reflect.apply(member, source, [argument]) : undefined;
  } catch {
    return undefined;
  }
}

function hasCallableSourceMember(source: object, name: 'itemAt' | 'keyAt' | 'indexOfKey'): boolean {
  try {
    return typeof Reflect.get(source, name) === 'function';
  } catch {
    return false;
  }
}

/**
 * The fail-safe view of one caller indexed source. Every read happens at call time (a source may
 * swap its count or closures and call `requestUpdate()`), but a throwing or non-numeric `count`
 * reads as `0`, a source without a callable `itemAt` reads as empty, and a non-callable or
 * throwing `keyAt`/`indexOfKey` behaves as absent. One view per source keeps its identity stable.
 */
const guardedIndexedSources = new WeakMap<object, LyraVirtualListIndexedSource<unknown>>();

function guardedIndexedSource(source: object): LyraVirtualListIndexedSource<unknown> {
  let guarded = guardedIndexedSources.get(source);
  if (guarded) return guarded;
  const keyAt = (index: number): string | number => {
    const key = callSourceMember(source, 'keyAt', index);
    return typeof key === 'string' || typeof key === 'number' ? key : index;
  };
  const indexOfKey = (key: string | number): number => {
    const index = callSourceMember(source, 'indexOfKey', key);
    return typeof index === 'number' ? index : -1;
  };
  guarded = Object.freeze({
    get count(): number {
      if (!hasCallableSourceMember(source, 'itemAt')) return 0;
      try {
        return finiteCount((source as { count?: unknown }).count as number);
      } catch {
        return 0;
      }
    },
    itemAt: (index: number): unknown => callSourceMember(source, 'itemAt', index),
    get keyAt() {
      return hasCallableSourceMember(source, 'keyAt') ? keyAt : undefined;
    },
    get indexOfKey() {
      return hasCallableSourceMember(source, 'indexOfKey') ? indexOfKey : undefined;
    },
  });
  guardedIndexedSources.set(source, guarded);
  return guarded;
}

/** Resolves the raw `source ?? items` value to a renderable collection: arrays pass through, any
 *  other object becomes its guarded indexed view, and `null`/primitives become an empty list. */
export function resolveVirtualListSource(value: unknown): LyraVirtualListSource<unknown> {
  if (isRuntimeArray(value)) return value;
  if ((typeof value === 'object' && value !== null) || typeof value === 'function') {
    return guardedIndexedSource(value);
  }
  return EMPTY_ITEMS;
}

/** An indexed source that has not loaded a row yet answers with the row's index as its key, and does
 *  not find that key. Without `indexOfKey` the index can be the row's real key. */
export function sourceRowLoading<T>(source: LyraVirtualListIndexedSource<T>, index: number): boolean {
  return !!source.keyAt && !!source.indexOfKey && source.keyAt(index) === index && source.indexOfKey(index) !== index;
}

/** Where an indexed source has the row of `key`, or -1. A loaded row must answer with that key itself. */
export function indexOfSourceKey<T>(source: LyraVirtualListIndexedSource<T>, key: string | number): number {
  const index = source.indexOfKey?.(key) ?? -1;
  if (!Number.isInteger(index) || index < 0 || index >= source.count) return -1;
  return !source.keyAt || Object.is(source.keyAt(index), key) || sourceRowLoading(source, index) ? index : -1;
}
