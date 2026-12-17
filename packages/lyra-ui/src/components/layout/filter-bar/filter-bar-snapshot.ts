import type { LyraFilterBarFieldValue, LyraFilterBarFilterDefinition } from './filter-bar.class.js';

// Copies authored filter definitions into detached, validated records.

export const MAX_FILTER_COLLECTION_ENTRIES = 10_000;

const MAX_FILTER_COLLECTION_NODES = 50_000;

const MAX_FILTER_COLLECTION_DEPTH = 16;

const OMIT_FILTER_VALUE = Symbol('omit-filter-value');

export const EMPTY_FILTERS: readonly LyraFilterBarFilterDefinition[] = Object.freeze([]);

interface FilterSnapshotBudget {
  remaining: number;
  readonly seen: WeakMap<object, unknown>;
}

/** `'plain'` for an ordinary or null-prototype record, `'other'` for any other object, and
 *  `'hostile'` when reading its prototype chain throws (a revoked or trapping Proxy). */
function filterRecordKind(value: object): 'plain' | 'other' | 'hostile' {
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null ? 'plain' : 'other';
  } catch {
    return 'hostile';
  }
}

/** The detached value, or the `OMIT_FILTER_VALUE` sentinel when the entry must be dropped.
 *  `detachRecord` snapshots this value's own enumerable data properties even when it is not a
 *  plain record (a filter definition or choice option, which are data by contract);
 *  `detachEntries` passes that to each entry when this value is an array. Any other non-plain
 *  object (a custom adapter instance, rendered content) is kept by identity. */
function snapshotFilterEntry(
  value: unknown,
  budget: FilterSnapshotBudget,
  depth: number,
  detachRecord = false,
  detachEntries = false,
): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
  if (typeof value === 'function') return value;
  if (depth > MAX_FILTER_COLLECTION_DEPTH || budget.remaining <= 0) return OMIT_FILTER_VALUE;
  const existing = budget.seen.get(value);
  if (existing !== undefined) return existing;

  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return OMIT_FILTER_VALUE;
  }
  if (isArray) {
    const output: unknown[] = [];
    budget.seen.set(value, output);
    let length = 0;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(value, 'length');
      if (
        descriptor &&
        'value' in descriptor &&
        typeof descriptor.value === 'number' &&
        Number.isSafeInteger(descriptor.value) &&
        descriptor.value >= 0
      ) {
        length = Math.min(descriptor.value, MAX_FILTER_COLLECTION_ENTRIES);
      }
    } catch {
      return Object.freeze(output);
    }
    for (let index = 0; index < length && budget.remaining > 0; index += 1) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      } catch {
        continue;
      }
      if (!descriptor || !('value' in descriptor)) continue;
      budget.remaining -= 1;
      const entry = snapshotFilterEntry(descriptor.value, budget, depth + 1, detachEntries);
      if (entry !== OMIT_FILTER_VALUE) output.push(entry);
    }
    return Object.freeze(output);
  }

  const kind = filterRecordKind(value);
  if (kind === 'hostile') return OMIT_FILTER_VALUE;
  if (kind === 'other' && !detachRecord) return value;
  const output: Record<PropertyKey, unknown> = {};
  budget.seen.set(value, output);
  let descriptors: PropertyDescriptorMap;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return OMIT_FILTER_VALUE;
  }
  let retained = 0;
  for (const key of Reflect.ownKeys(descriptors)) {
    if (retained >= MAX_FILTER_COLLECTION_ENTRIES || budget.remaining <= 0) break;
    const descriptor = descriptors[key as keyof PropertyDescriptorMap];
    if (!descriptor?.enumerable || !('value' in descriptor)) continue;
    retained += 1;
    budget.remaining -= 1;
    // Lit TemplateResults are immutable rendering identities rather than plain filter data. Their
    // `strings` array carries a non-enumerable `raw` contract that a record clone cannot preserve.
    const entry = key === 'icon'
      ? descriptor.value
      : snapshotFilterEntry(descriptor.value, budget, depth + 1, false, key === 'options');
    if (entry !== OMIT_FILTER_VALUE) {
      Object.defineProperty(output, key, {
        value: entry,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
  }
  return Object.freeze(output);
}

export function snapshotFilterDefinitions(
  value: readonly LyraFilterBarFilterDefinition[] | null | undefined,
): readonly LyraFilterBarFilterDefinition[] {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return EMPTY_FILTERS;
  }
  if (!isArray) return EMPTY_FILTERS;
  const snapshot = snapshotFilterEntry(
    value,
    { remaining: MAX_FILTER_COLLECTION_NODES, seen: new WeakMap() },
    0,
    false,
    true,
  );
  // `value` was synchronously proven to be an array above. Snapshotting an array always returns
  // its frozen array clone; the non-array fallback was unreachable through this private path.
  return snapshot as readonly LyraFilterBarFilterDefinition[];
}

export function snapshotFilterFieldValue(value: unknown): LyraFilterBarFieldValue {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return undefined;
  }
  if (!isArray) {
    return typeof value === 'string' || typeof value === 'boolean' || value === undefined
      ? value
      : undefined;
  }
  const output: string[] = [];
  let sourceLength = 0;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, 'length');
    if (
      descriptor &&
      'value' in descriptor &&
      typeof descriptor.value === 'number' &&
      Number.isSafeInteger(descriptor.value) &&
      descriptor.value >= 0
    ) {
      sourceLength = descriptor.value;
    }
  } catch {
    return Object.freeze(output);
  }
  const length = Math.min(sourceLength, MAX_FILTER_COLLECTION_ENTRIES);
  for (let index = 0; index < length; index += 1) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      continue;
    }
    if (descriptor && 'value' in descriptor && typeof descriptor.value === 'string') {
      output.push(descriptor.value);
    }
  }
  return Object.freeze(output);
}
