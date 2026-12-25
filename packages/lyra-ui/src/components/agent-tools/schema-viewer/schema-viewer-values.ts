import { isSnapshotArrayIndex as isArrayIndex } from '../../../internal/structured-snapshot.js';

const MAX_CONSTRAINT_VALUES = 50;
const MAX_CONSTRAINT_VALUE_CHARACTERS = 1_000;
const MAX_CONSTRAINT_OBJECT_NODES = 50;
/** Leading positions probed one by one before a mostly empty array is read through its own keys. */
const MAX_CONSTRAINT_INDEX_PROBES = 1_000;

/** Bounds a displayed value; a cut one always ends in an ellipsis. */
export function clipText(text: string): string {
  return text.length > MAX_CONSTRAINT_VALUE_CHARACTERS
    ? `${text.slice(0, MAX_CONSTRAINT_VALUE_CHARACTERS)}…`
    : text;
}

/** Characters that a reader cannot see or tell apart, and those that separate or quote listed names. */
const UNCLEAR_NAME = /[,|"]|[^\P{C}]|[^\P{Z} ]|^ | $| {2}/u;

/** A name from the schema as shown text. One that could pass for another is quoted, with every
 *  invisible character spelled out. */
export function nameText(name: string): string {
  if (name !== '' && !UNCLEAR_NAME.test(name)) return clipText(name);
  return clipText(JSON.stringify(name).replace(/[^\P{C}]|[^\P{Z} ]|(?<= ) /gu, (character) =>
    Array.from({ length: character.length }, (_, index) =>
      `\\u${character.charCodeAt(index).toString(16).padStart(4, '0')}`).join('')));
}

const presentIndexCache = new WeakMap<readonly unknown[], readonly number[]>();

/**
 * The first present indices of a frozen snapshot array, one more than can be shown so a caller can
 * tell that it stopped early. A dense array fills the list from its leading positions without
 * listing its keys. A mostly empty one is then read through its own keys, which costs its entries
 * (bounded by the schema snapshot) rather than its length. Cached, because many nodes may share one
 * array and every selection renders them all again.
 */
function presentIndices(items: readonly unknown[]): readonly number[] {
  const cached = presentIndexCache.get(items);
  if (cached) return cached;
  const indices: number[] = [];
  const probes = Math.min(items.length, MAX_CONSTRAINT_INDEX_PROBES);
  for (let index = 0; index < probes && indices.length <= MAX_CONSTRAINT_VALUES; index++) {
    if (Object.hasOwn(items, index)) indices.push(index);
  }
  if (items.length > probes && indices.length <= MAX_CONSTRAINT_VALUES) {
    for (const key of Object.keys(items)) {
      if (!isArrayIndex(key) || Number(key) < probes) continue;
      indices.push(Number(key));
      if (indices.length > MAX_CONSTRAINT_VALUES) break;
    }
  }
  presentIndexCache.set(items, indices);
  return indices;
}

/**
 * Formats the own entries of `items` in index order, skipping holes. `admit` gates each present
 * entry and never accepts more than `MAX_CONSTRAINT_VALUES`; the scan reports truncation when it
 * stops early.
 */
function scanConstraintEntries(
  items: readonly unknown[],
  admit: (count: number) => boolean,
  format: (value: unknown) => string
): { values: string[]; truncated: boolean } {
  const values: string[] = [];
  for (const index of presentIndices(items)) {
    if (!admit(values.length)) return { values, truncated: true };
    values.push(format(items[index]));
  }
  return { values, truncated: false };
}

export function formatConstraintList(items: readonly unknown[]): string {
  const { values, truncated } = scanConstraintEntries(
    items,
    (count) => count < MAX_CONSTRAINT_VALUES,
    constraintValue
  );
  return `[${values.join(', ')}${
    truncated ? ', …' : ''
  }]`;
}

export function constraintValue(value: unknown): string {
  const seen = new Set<object>();
  let remaining = MAX_CONSTRAINT_OBJECT_NODES;
  const visit = (candidate: unknown, depth: number): string => {
    remaining--;
    if (candidate === null) return 'null';
    // The ellipsis follows the closing quote, so it cannot be mistaken for part of the value.
    if (typeof candidate === 'string')
      return candidate.length > MAX_CONSTRAINT_VALUE_CHARACTERS
        ? `${JSON.stringify(candidate.slice(0, MAX_CONSTRAINT_VALUE_CHARACTERS))}…`
        : JSON.stringify(candidate);
    if (typeof candidate === 'number' || typeof candidate === 'boolean')
      return String(candidate);
    if (typeof candidate === 'bigint') return `${candidate.toString()}n`;
    if (candidate === undefined) return 'undefined';
    if (typeof candidate !== 'object') return String(candidate);
    if (seen.has(candidate)) return '[Circular]';
    if (depth >= 3) return Array.isArray(candidate) ? '[…]' : '{…}';
    seen.add(candidate);
    let result: string;
    if (Array.isArray(candidate)) {
      const { values, truncated } = scanConstraintEntries(
        candidate as readonly unknown[],
        (count) => count < MAX_CONSTRAINT_VALUES && remaining > 0,
        (entry) => visit(entry, depth + 1)
      );
      result = `[${values.join(', ')}${
        truncated ? (values.length > 0 ? ', …' : '…') : ''
      }]`;
    } else {
      const record = candidate as Record<string, unknown>;
      const entries: string[] = [];
      let truncated = false;
      for (const key in record) {
        if (!Object.hasOwn(record, key)) continue;
        if (entries.length >= MAX_CONSTRAINT_VALUES || remaining <= 0) {
          truncated = true;
          break;
        }
        entries.push(`${JSON.stringify(key)}: ${visit(record[key], depth + 1)}`);
      }
      result = `{${entries.join(', ')}${
        truncated ? (entries.length > 0 ? ', …' : '…') : ''
      }}`;
    }
    seen.delete(candidate);
    return clipText(result);
  };
  return visit(value, 0);
}

interface RequiredList {
  readonly names: ReadonlySet<string>;
  /** Whether every present entry is a property name. */
  readonly wellFormed: boolean;
}

const requiredListCache = new WeakMap<readonly unknown[], RequiredList>();

/** Indexes a frozen `required` array once, however many nodes and renders share it. */
export function requiredList(required: readonly unknown[]): RequiredList {
  let cached = requiredListCache.get(required);
  if (!cached) {
    const names = new Set<string>();
    let wellFormed = true;
    for (const key of Object.keys(required)) {
      if (!isArrayIndex(key)) continue;
      const entry = required[Number(key)];
      if (typeof entry === 'string') names.add(entry);
      else if (entry !== undefined) wellFormed = false;
    }
    cached = { names, wellFormed };
    requiredListCache.set(required, cached);
  }
  return cached;
}

/** Stands in for the property map of a node that has none. */
const NO_PROPERTIES = Object.freeze({});
const unmatchedCache = new WeakMap<readonly unknown[], WeakMap<object, readonly string[]>>();

/** Required names without an entry in `properties`, one more than a row can show. */
export function unmatchedRequired(required: readonly unknown[], properties: object = NO_PROPERTIES): readonly string[] {
  let byProperties = unmatchedCache.get(required);
  if (!byProperties) unmatchedCache.set(required, byProperties = new WeakMap());
  let names = byProperties.get(properties);
  if (!names) {
    const unmatched: string[] = [];
    for (const name of requiredList(required).names) {
      if (Object.hasOwn(properties, name)) continue;
      unmatched.push(name);
      if (unmatched.length > MAX_CONSTRAINT_VALUES) break;
    }
    byProperties.set(properties, names = unmatched);
  }
  return names;
}
