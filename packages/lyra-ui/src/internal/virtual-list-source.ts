import type { LyraVirtualListIndexedSource } from '../data-sources.js';
import { finiteCount } from './numbers.js';
import { isRuntimeArray } from './object-guards.js';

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
export function resolveVirtualListSource(value: unknown): readonly unknown[] | LyraVirtualListIndexedSource {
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
