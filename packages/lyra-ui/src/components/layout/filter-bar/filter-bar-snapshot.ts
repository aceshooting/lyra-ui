import { noChange, nothing } from 'lit';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { LyraFilterBarFieldValue, LyraFilterBarFilterDefinition } from './filter-bar-types.js';

// Copies authored filter definitions into detached, validated records.

export const MAX_FILTER_COLLECTION_ENTRIES = 10_000;

const MAX_FILTER_COLLECTION_NODES = 50_000;

const MAX_FILTER_COLLECTION_DEPTH = 16;

const MAX_FILTER_ICON_VALUES = 256;
const MAX_FILTER_ICON_DEPTH = 8;

const OMIT_FILTER_VALUE = Symbol('omit-filter-value');
const REJECTED_FILTER_ICON = Symbol('rejected-filter-icon');

export const EMPTY_FILTERS: readonly LyraFilterBarFilterDefinition[] = Object.freeze([]);

function projectFilterIconArray(
  value: unknown,
  budget: { remaining: number },
  depth: number,
): unknown[] | typeof REJECTED_FILTER_ICON {
  const length = getOwnDataDescriptor(value as object, 'length');
  if (length === MISSING_OWN_DATA_DESCRIPTOR || length === UNSAFE_OWN_DATA_DESCRIPTOR) {
    return REJECTED_FILTER_ICON;
  }
  const count = length.value;
  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > budget.remaining
  ) {
    return REJECTED_FILTER_ICON;
  }
  const out: unknown[] = [];
  for (let index = 0; index < count; index += 1) {
    const entry = getOwnDataDescriptor(value as object, index);
    if (entry === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_FILTER_ICON;
    const projected = projectFilterIconValue(
      entry === MISSING_OWN_DATA_DESCRIPTOR ? undefined : entry.value,
      budget,
      depth + 1,
    );
    if (projected === REJECTED_FILTER_ICON) return REJECTED_FILTER_ICON;
    out.push(projected);
  }
  return out;
}

/**
 * Returns a safe, renderable copy of a filter or option `icon`: text, a finite number, a DOM
 * element, or a genuine Lit template/directive result read strictly through own data descriptors.
 * Rejects symbols, revoked/trapping proxies, accessor-backed fake templates, and plain objects
 * whose coercion could throw inside `render()`.
 */
function projectFilterIconValue(
  value: unknown,
  budget: { remaining: number },
  depth: number,
): unknown {
  budget.remaining -= 1;
  if (budget.remaining < 0 || depth > MAX_FILTER_ICON_DEPTH) return REJECTED_FILTER_ICON;
  if (
    value === undefined ||
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : REJECTED_FILTER_ICON;
  if (value === nothing || value === noChange) return value;
  if (typeof value === 'function') return depth > 0 ? value : REJECTED_FILTER_ICON;
  if (typeof value !== 'object') return REJECTED_FILTER_ICON;
  if (isElementNode(value)) return value;
  if (isRuntimeArray(value)) return projectFilterIconArray(value, budget, depth);
  const type = getOwnDataDescriptor(value, '_$litType$');
  if (type !== MISSING_OWN_DATA_DESCRIPTOR) {
    if (
      type === UNSAFE_OWN_DATA_DESCRIPTOR ||
      (type.value !== 1 && type.value !== 2 && type.value !== 3)
    ) {
      return REJECTED_FILTER_ICON;
    }
    const strings = getOwnDataDescriptor(value, 'strings');
    const values = getOwnDataDescriptor(value, 'values');
    if (
      strings === MISSING_OWN_DATA_DESCRIPTOR ||
      strings === UNSAFE_OWN_DATA_DESCRIPTOR ||
      values === MISSING_OWN_DATA_DESCRIPTOR ||
      values === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !isRuntimeArray(strings.value) ||
      !Object.isFrozen(strings.value) ||
      typeof getOwnDataDescriptor(strings.value, 'raw') === 'symbol' ||
      !isRuntimeArray(values.value)
    ) {
      return REJECTED_FILTER_ICON;
    }
    const projected = projectFilterIconArray(values.value, budget, depth);
    if (projected === REJECTED_FILTER_ICON) return REJECTED_FILTER_ICON;
    return { ['_$litType$']: type.value, strings: strings.value, values: projected };
  }
  const directive = getOwnDataDescriptor(value, '_$litDirective$');
  if (
    directive === MISSING_OWN_DATA_DESCRIPTOR ||
    directive === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof directive.value !== 'function'
  ) {
    return REJECTED_FILTER_ICON;
  }
  const args = getOwnDataDescriptor(value, 'values');
  if (
    args === MISSING_OWN_DATA_DESCRIPTOR ||
    args === UNSAFE_OWN_DATA_DESCRIPTOR ||
    !isRuntimeArray(args.value)
  ) {
    return REJECTED_FILTER_ICON;
  }
  const length = getOwnDataDescriptor(args.value, 'length');
  if (length === MISSING_OWN_DATA_DESCRIPTOR || length === UNSAFE_OWN_DATA_DESCRIPTOR) {
    return REJECTED_FILTER_ICON;
  }
  const count = length.value;
  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > budget.remaining
  ) {
    return REJECTED_FILTER_ICON;
  }
  budget.remaining -= count;
  const copied: unknown[] = [];
  for (let index = 0; index < count; index += 1) {
    const entry = getOwnDataDescriptor(args.value, index);
    if (entry === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_FILTER_ICON;
    copied.push(entry === MISSING_OWN_DATA_DESCRIPTOR ? undefined : entry.value);
  }
  return { ['_$litDirective$']: directive.value, values: copied };
}

function projectFilterIcon(value: unknown): unknown {
  const projected = projectFilterIconValue(value, { remaining: MAX_FILTER_ICON_VALUES }, 0);
  return projected === REJECTED_FILTER_ICON ? OMIT_FILTER_VALUE : projected;
}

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
    // Validate icons against hostile values (symbols, proxies, fake templates) while preserving
    // genuine Lit TemplateResults, directives, DOM elements, strings, and finite numbers.
    const entry = key === 'icon'
      ? projectFilterIcon(descriptor.value)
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
