import {
  snapshotStructuredData,
  isSnapshotArrayIndex as isArrayIndex,
  type SnapshotStructure,
} from '../../../internal/structured-snapshot.js';
import type { JsonSchemaNode } from './schema-viewer-types.js';

export const MAX_SCHEMA_DEPTH = 100;
/** Source keys compared with their copies; as large as the work budget of the snapshot itself. */
const MAX_COMPARED_KEYS = 200_000;

export const RECORD_SCHEMA_BRANCH_KEYS: ReadonlySet<string> = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
export const SINGLE_SCHEMA_BRANCH_KEYS: ReadonlySet<string> = new Set(['items', 'additionalProperties', 'not', 'if', 'then', 'else']);
export const ARRAY_SCHEMA_BRANCH_KEYS: ReadonlySet<string> = new Set(['allOf', 'anyOf', 'oneOf']);

/** The record forms JSON Schema defines as equivalent to the boolean schemas `true` and `false`. */
export const ANY_SCHEMA: JsonSchemaNode = Object.freeze({});
export const NO_SCHEMA: JsonSchemaNode = Object.freeze({ not: Object.freeze({}) });

export function isPlainSchemaRecord(value: unknown): value is JsonSchemaNode {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isBooleanSchema(schema: JsonSchemaNode | undefined): boolean {
  return schema === ANY_SCHEMA || schema === NO_SCHEMA;
}

/** A sub-schema as a record, with `true` and `false` as their shared record forms. */
export function asSchemaNode(value: unknown): JsonSchemaNode | undefined {
  if (typeof value === 'boolean') return value ? ANY_SCHEMA : NO_SCHEMA;
  return isPlainSchemaRecord(value) ? value : undefined;
}

/** Structural maps and tuples are containers, while their children consume schema nodes.
 * Their depth follows schema nesting rather than counting the intervening map/array twice. */
function schemaStructure(depth: number): SnapshotStructure {
  const child = (value: unknown): SnapshotStructure =>
    typeof value === 'boolean' ? { depth: depth + 1 } : schemaStructure(depth + 1);
  return {
    shape: 'record',
    depth,
    child: (key, value) => {
      const structural =
        RECORD_SCHEMA_BRANCH_KEYS.has(key) ||
        ARRAY_SCHEMA_BRANCH_KEYS.has(key) ||
        SINGLE_SCHEMA_BRANCH_KEYS.has(key);
      if (structural && depth >= MAX_SCHEMA_DEPTH) return undefined;
      if (RECORD_SCHEMA_BRANCH_KEYS.has(key)) return {
        shape: 'record', depth: depth + 1, container: false,
        child: (_name, entry) => child(entry),
      };
      let array = false;
      try { array = Array.isArray(value); } catch { /* The walker rejects revoked proxies. */ }
      if (ARRAY_SCHEMA_BRANCH_KEYS.has(key) || (key === 'items' && array)) return {
        shape: 'array', depth: depth + 1, container: false,
        child: (index, entry) => isArrayIndex(index) ? child(entry) : { depth: depth + 1 },
      };
      if (SINGLE_SCHEMA_BRANCH_KEYS.has(key)) {
        let isObj = false;
        try { isObj = value !== null && typeof value === 'object' && !array; } catch { /* Reject revoked proxies. */ }
        return isObj ? schemaStructure(depth + 1) : { depth: depth + 1 };
      }
      return { depth: depth + 1 };
    },
  };
}

/** Source keys that have no entry in a retained copy, by copy. */
const droppedKeys = new WeakMap<object, readonly string[]>();

/** The keys of the source record or array that its snapshot had to leave out. */
export function droppedKeysOf(snapshot: object): readonly string[] {
  return droppedKeys.get(snapshot) ?? [];
}

/** Copies a caller's schema and reports whether anything in it was left out of the copy. */
export function snapshotSchema(value: unknown): { schema: JsonSchemaNode | null; incomplete: boolean } {
  if (value === null || value === undefined) return { schema: null, incomplete: false };
  if (typeof value === 'boolean') return { schema: asSchemaNode(value)!, incomplete: false };
  let compared = 0;
  let dropped = false;
  const snapshot = snapshotStructuredData(value, {
    profile: 'schema',
    structure: schemaStructure(0),
    onClone: (source, copy) => {
      const names: string[] = [];
      try {
        for (const key in source) {
          if (++compared > MAX_COMPARED_KEYS) { dropped = true; break; }
          if (Object.hasOwn(copy, key)) continue;
          const descriptor = Object.getOwnPropertyDescriptor(source, key);
          if (!descriptor?.enumerable) continue;
          // An entry that is explicitly undefined says nothing, so nothing is lost with it.
          if (Object.hasOwn(descriptor, 'value') && descriptor.value === undefined) continue;
          names.push(key);
        }
      } catch {
        dropped = true;
      }
      if (names.length === 0) return;
      dropped = true;
      droppedKeys.set(copy, names);
    },
  });
  const schema = (snapshot.value as JsonSchemaNode | undefined) ?? null;
  return { schema, incomplete: schema === null || snapshot.truncated || dropped };
}
