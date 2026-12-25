import { fields, resolveNestedSchema, type Fields } from './openapi-reference.js';

/** Schema nodes per part. A part repeats the ancestors of its first node, which still leaves it
 *  under the 500 nodes one schema view renders. */
export const SCHEMA_PART_NODES = 450;
/** Parts one schema can be expanded to. */
export const MAX_SCHEMA_PARTS = 10;
/** Nesting levels a schema view renders by default; deeper nodes are not counted. */
const VISIBLE_SCHEMA_DEPTH = 20;
/** References resolved past the last node of a part. */
const RESOLUTION_MARGIN = 62;

const RECORD_KEYS = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
const LIST_KEYS = new Set(['allOf', 'anyOf', 'oneOf', 'items']);
const NODE_KEYS = new Set(['additionalProperties', 'not', 'if', 'then', 'else', 'items']);

const isNode = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export interface SchemaPart {
  readonly schema: unknown;
  /** Whether nodes follow this part. */
  readonly more: boolean;
  /** Cap hit when nested schema resolution stopped early without further parts to expand. */
  readonly truncatedLimit?: number;
}

/**
 * Resolves one part of a schema: the nodes numbered `part * 450` up to the next 450 in document
 * order, together with their ancestors, so a schema of any size is readable part by part while each
 * view stays bounded. A schema that fits in the first part is returned whole.
 */
export function schemaPart(doc: Fields, value: unknown, part = 0): SchemaPart {
  const start = part * SCHEMA_PART_NODES;
  const end = start + SCHEMA_PART_NODES;
  let nestedLimit: number | undefined;
  const resolved = resolveNestedSchema(doc, value, end + RESOLUTION_MARGIN, (limit) => {
    nestedLimit ??= limit;
  });
  if (!isNode(resolved)) return { schema: resolved, more: false };
  let count = 0;
  let more = false;

  /** The node with only its descendants of this part, or undefined when none of it belongs here. */
  const visit = (node: Fields, depth: number): Fields | undefined => {
    if (count >= end) {
      more = true;
      return undefined;
    }
    let kept = count++ >= start;
    if (depth >= VISIBLE_SCHEMA_DEPTH) return kept ? node : undefined;
    const out: Record<string, unknown> = {};
    for (const key in node) {
      if (!Object.hasOwn(node, key)) continue;
      const entry = node[key];
      if (RECORD_KEYS.has(key) && isNode(entry)) {
        const map: Record<string, unknown> = {};
        for (const name in entry) {
          if (!Object.hasOwn(entry, name)) continue;
          const child = entry[name];
          const next = isNode(child) ? visit(child, depth + 1) : child;
          if (next === undefined) continue;
          // An own data property whatever the name, `__proto__` included.
          Object.defineProperty(map, name, { value: next, enumerable: true });
          if (isNode(child)) kept = true;
        }
        out[key] = map;
      } else if (LIST_KEYS.has(key) && Array.isArray(entry)) {
        // Holes keep the original position of every entry that is shown.
        const list = new Array<unknown>(entry.length);
        entry.forEach((child: unknown, index) => {
          const next = isNode(child) ? visit(child, depth + 1) : child;
          if (next === undefined) return;
          list[index] = next;
          if (isNode(child)) kept = true;
        });
        out[key] = list;
      } else if (NODE_KEYS.has(key) && isNode(entry)) {
        const next = visit(entry, depth + 1);
        if (next === undefined) continue;
        out[key] = next;
        kept = true;
      } else {
        out[key] = entry;
      }
    }
    return kept ? out : undefined;
  };

  const pruned = visit(fields(resolved), 0);
  const truncatedLimit = !more && nestedLimit !== undefined ? nestedLimit : undefined;
  return {
    schema: part === 0 && !more ? resolved : pruned,
    more,
    ...(truncatedLimit !== undefined ? { truncatedLimit } : {}),
  };
}
