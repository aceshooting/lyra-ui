import { snapshotStructuredData } from '../../../internal/structured-snapshot.js';

export type Fields = Readonly<Record<string, unknown>>;

export function fields(value: unknown): Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
}

const MAX_STRING_FIELD_LENGTH = 8_192;
const MAX_TAG_DESCRIPTIONS = 1_000;

/** Shared references can have thousands of entries. Materialize only the visible prefix and report truncation. */
export function firstEntriesBounded(value: unknown, limit: number): { readonly entries: [string, unknown][]; readonly truncated: boolean } {
  const record = fields(value);
  const items: [string, unknown][] = [];
  let truncated = false;
  for (const key in record) {
    if (!Object.hasOwn(record, key)) continue;
    if (items.length >= limit) {
      truncated = true;
      break;
    }
    items.push([key, record[key]]);
  }
  return { entries: items, truncated };
}

/** Shared references can have thousands of entries. Materialize only the visible prefix. */
export function firstEntries(value: unknown, limit: number): [string, unknown][] {
  return firstEntriesBounded(value, limit).entries;
}

export function stringField(value: unknown, onTruncate?: (limit: number) => void): string {
  if (typeof value !== 'string') return '';
  if (value.length > MAX_STRING_FIELD_LENGTH) {
    onTruncate?.(MAX_STRING_FIELD_LENGTH);
    return value.slice(0, MAX_STRING_FIELD_LENGTH);
  }
  return value;
}

function resolvePointerTarget(doc: Fields, ref: string): Fields | undefined {
  if (!ref.startsWith('#/') || ref.length > 4096) return undefined;
  let target: unknown = doc;
  try {
    for (const token of decodeURIComponent(ref.slice(2)).split('/')) {
      const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
      if (Array.isArray(target)) {
        // RFC 6901 array index: zero or a decimal without leading zeros.
        target = /^(0|[1-9]\d{0,8})$/.test(key) ? target[Number(key)] : undefined;
        continue;
      }
      const record = fields(target);
      target = Object.hasOwn(record, key) ? record[key] : undefined;
    }
  } catch {
    return undefined;
  }
  // An array is not a reference object; the `$ref` stays literal instead of becoming `{}`.
  return target && typeof target === 'object' && !Array.isArray(target) ? (target as Fields) : undefined;
}

/** Resolve local JSON pointers only. Cycles, missing targets and external references stay literal. */
export function resolveReference(doc: Fields, value: unknown): Fields {
  let node = fields(value);
  const seen = new Set<string>();
  while (typeof node['$ref'] === 'string' && node['$ref'].startsWith('#/') && seen.size < 16) {
    const ref = node['$ref'];
    if (seen.has(ref) || ref.length > 4096) break;
    seen.add(ref);
    const target = resolvePointerTarget(doc, ref);
    if (!target) break;
    node = target;
  }
  return node;
}

const MAX_NESTED_SCHEMA_DEPTH = 24;
const MAX_NESTED_SCHEMA_NODES = 512;
const SCHEMA_RECORD_MAP_KEYS = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
const SCHEMA_ARRAY_KEYS = new Set(['allOf', 'anyOf', 'oneOf']);
const SCHEMA_SINGLE_KEYS = new Set(['additionalProperties', 'not', 'if', 'then', 'else']);

/** Plain assignment of a property called `__proto__` would replace the prototype instead. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') Object.defineProperty(target, key, { value, configurable: true, enumerable: true, writable: true });
  else target[key] = value;
}

/**
 * Lazily resolves nested local JSON Pointer `$ref`s within an OpenAPI schema (called only when an
 * operation is expanded). Protects against reference cycles via ancestor tracking and bounds total
 * materialized objects (`maxNodes`) so pathological graphs fail closed with literal `$ref`s.
 */
export function resolveNestedSchema(
  doc: Fields,
  value: unknown,
  maxNodes = MAX_NESTED_SCHEMA_NODES,
  onTruncate?: (limit: number) => void,
): unknown {
  if (value === undefined || typeof value === 'boolean') return value;
  const budget = { remaining: maxNodes };

  const visit = (candidate: unknown, depth: number, activeRefs: ReadonlySet<string>): unknown => {
    if (candidate === null || typeof candidate !== 'object') return candidate;
    if (depth > MAX_NESTED_SCHEMA_DEPTH) {
      onTruncate?.(MAX_NESTED_SCHEMA_DEPTH);
      return candidate;
    }
    if (budget.remaining <= 0) {
      onTruncate?.(maxNodes);
      return candidate;
    }
    if (Array.isArray(candidate)) {
      let changed = false;
      const items = candidate.map((entry) => {
        const next = visit(entry, depth + 1, activeRefs);
        if (next !== entry) changed = true;
        return next;
      });
      return changed ? Object.freeze(items) : candidate;
    }
    const raw = candidate as Fields;
    let base = raw;
    let nextRefs = activeRefs;
    let resolvedRef = false;
    if (typeof raw['$ref'] === 'string' && raw['$ref'].startsWith('#/')) {
      const chain = new Set<string>();
      let current: Fields = raw;
      let resolvedTarget: Fields | undefined;
      while (typeof current['$ref'] === 'string' && current['$ref'].startsWith('#/') && chain.size < 16) {
        const ref = current['$ref'];
        if (activeRefs.has(ref) || chain.has(ref) || ref.length > 4096) {
          resolvedTarget = undefined;
          break;
        }
        const target = resolvePointerTarget(doc, ref);
        if (!target) {
          resolvedTarget = undefined;
          break;
        }
        chain.add(ref);
        resolvedTarget = target;
        current = target;
      }
      if (resolvedTarget) {
        resolvedRef = true;
        const nextSet = new Set(activeRefs);
        for (const ref of chain) nextSet.add(ref);
        nextRefs = nextSet;
        // Merge target with any OpenAPI 3.1 / JSON Schema sibling keywords on the referencing node.
        const merged: Record<string, unknown> = {};
        for (const key in resolvedTarget) {
          if (Object.hasOwn(resolvedTarget, key)) setOwn(merged, key, resolvedTarget[key]);
        }
        for (const key in raw) {
          if (Object.hasOwn(raw, key) && key !== '$ref') setOwn(merged, key, raw[key]);
        }
        base = merged;
      }
    }

    let changed = resolvedRef;
    const out: Record<string, unknown> = {};
    for (const key in base) {
      if (!Object.hasOwn(base, key)) continue;
      const entry = base[key];
      let nextValue: unknown = entry;
      if (SCHEMA_RECORD_MAP_KEYS.has(key) && entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const map = entry as Fields;
        let mapChanged = false;
        const resolvedMap: Record<string, unknown> = {};
        for (const propKey in map) {
          if (!Object.hasOwn(map, propKey)) continue;
          const child = map[propKey];
          const resolvedChild = visit(child, depth + 1, nextRefs);
          if (resolvedChild !== child) mapChanged = true;
          setOwn(resolvedMap, propKey, resolvedChild);
        }
        if (mapChanged) nextValue = Object.freeze(resolvedMap);
      } else if (SCHEMA_ARRAY_KEYS.has(key) && Array.isArray(entry)) {
        nextValue = visit(entry, depth + 1, nextRefs);
      } else if (key === 'items') {
        nextValue = visit(entry, depth + 1, nextRefs);
      } else if (SCHEMA_SINGLE_KEYS.has(key) && entry && typeof entry === 'object' && !Array.isArray(entry)) {
        nextValue = visit(entry, depth + 1, nextRefs);
      }
      if (nextValue !== entry) changed = true;
      setOwn(out, key, nextValue);
    }
    if (!changed) return raw;
    budget.remaining -= 1;
    return Object.freeze(out);
  };

  return visit(value, 0, new Set());
}

/** One method of one path, before its details are resolved. */
export interface Operation {
  path: string;
  method: string;
  group: string;
  operation: Fields;
  parameters: readonly unknown[];
  /** The server that applies: the first of the operation, else of its path, else of the document. */
  server: unknown;
}

/** The fragment, selection and heading key of an operation. */
export function operationKey(item: Pick<Operation, 'method' | 'path'>): string {
  return item.method + ' ' + item.path;
}

export interface OpenapiDocumentTruncation {
  readonly kind: 'tags' | 'strings';
  readonly limit: number;
}

/** Descriptions of the root `tags` entries; the first entry of a repeated name wins. */
function tagDescriptions(
  value: unknown,
  recordTruncation: (truncation: OpenapiDocumentTruncation) => void,
): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  const list = Array.isArray(value) ? value : [];
  if (list.length > MAX_TAG_DESCRIPTIONS) {
    recordTruncation({ kind: 'tags', limit: MAX_TAG_DESCRIPTIONS });
  }
  const onStringTruncate = (limit: number): void => { recordTruncation({ kind: 'strings', limit }); };
  for (const entry of list.slice(0, MAX_TAG_DESCRIPTIONS)) {
    const tag = fields(entry);
    const description = stringField(tag['description'], onStringTruncate).trim();
    if (typeof tag['name'] === 'string' && description) {
      const name = stringField(tag['name'], onStringTruncate);
      if (!result.has(name)) result.set(name, description);
    }
  }
  return result;
}

const methods = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export function readReference(input: unknown) {
  const snapshot = snapshotStructuredData(input, { profile: 'openapi' });
  if (snapshot.truncated) throw new RangeError();
  const doc = fields(snapshot.value);
  if (snapshot.invalid || !/^3\.(0|1|2)\.\d+$/.test(stringField(doc['openapi'])) ||
      !doc['paths'] || typeof doc['paths'] !== 'object' || Array.isArray(doc['paths'])) throw new TypeError();
  const truncations: OpenapiDocumentTruncation[] = [];
  const seenTruncations = new Set<string>();
  const recordTruncation = (truncation: OpenapiDocumentTruncation): void => {
    const key = `${truncation.kind}:${truncation.limit}`;
    if (!seenTruncations.has(key)) {
      seenTruncations.add(key);
      truncations.push(truncation);
    }
  };
  const info = fields(doc['info']);
  const onStringTruncate = (limit: number): void => { recordTruncation({ kind: 'strings', limit }); };
  stringField(info['title'], onStringTruncate);
  stringField(info['description'], onStringTruncate);
  const operations: Operation[] = [];
  for (const [path, entry] of Object.entries(fields(doc['paths']))) {
    if (!path.startsWith('/')) continue;
    const item = resolveReference(doc, entry);
    for (const method of methods) {
      const operation = fields(item[method]);
      if (!item[method] || typeof item[method] !== 'object' || Array.isArray(item[method])) continue;
      if (operations.length >= 1000 || path.length > 4096) throw new RangeError();
      const group = Array.isArray(operation['tags']) ? stringField(operation['tags'][0], onStringTruncate) : '';
      stringField(operation['summary'], onStringTruncate);
      const parameters = Array.isArray(item['parameters']) ? item['parameters'] : [];
      const servers = [operation['servers'], item['servers'], doc['servers']]
        .find((list): list is unknown[] => Array.isArray(list) && list.length > 0);
      operations.push({ path, method: method.toUpperCase(), group, operation, parameters, server: servers?.[0] });
    }
  }
  return { doc, operations, tags: tagDescriptions(doc['tags'], recordTruncation), truncations: Object.freeze(truncations) };
}

const MAX_NAMED_SCHEMA_NODES = 2000;

/** Names of the component schemas an operation refers to in its parameters, body and responses. */
export function schemaNames(doc: Fields, item: Operation): readonly string[] {
  const names = new Set<string>();
  const seen = new Set<object>();
  const { operation } = item;
  const queue: unknown[] = [item.parameters, operation['parameters'], operation['requestBody'], operation['responses']];
  const maps = new Set<unknown>([operation['responses']]);
  for (let index = 0; index < queue.length && seen.size < MAX_NAMED_SCHEMA_NODES; index++) {
    const node = queue[index];
    if (node === null || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    const map = maps.has(node);
    const ref = map ? undefined : (node as Fields)['$ref'];
    if (typeof ref === 'string') {
      const name = /^#\/components\/schemas\/([^/]+)$/.exec(ref.slice(0, 4096))?.[1];
      if (name === undefined) queue.push(resolvePointerTarget(doc, ref));
      else names.add(decodedToken(name));
    }
    for (const key in node) {
      // Map entries are names, even when they spell a sample keyword like default.
      if (!Object.hasOwn(node, key) || (!map && /^(?:examples?|default|enum|const)$/.test(key))) continue;
      const child = (node as Fields)[key];
      if (!map && (SCHEMA_RECORD_MAP_KEYS.has(key) || /^(?:headers|content|encoding|dependentSchemas)$/.test(key))) {
        maps.add(child);
      }
      queue.push(child);
    }
  }
  return [...names];
}

function decodedToken(token: string): string {
  try { return decodeURIComponent(token).replace(/~1/g, '/').replace(/~0/g, '~'); } catch { return token; }
}

/** Serialize a bounded JSON example and distinguish cap hits from cyclic/non-serializable input. */
export function exampleCodeResult(example: unknown): { readonly code: string | undefined; readonly truncated: boolean } {
  let remaining = 8192;
  let nodes = 256;
  try {
    return {
      code: JSON.stringify(example, (key, value: unknown) => {
        remaining -= key.length + (typeof value === 'string' ? value.length : 1);
        if (--nodes < 0 || remaining < 0) throw new RangeError();
        return value;
      }, 2),
      truncated: false,
    };
  } catch (error) {
    return { code: undefined, truncated: error instanceof RangeError };
  }
}

/** @internal Serialize a bounded JSON example. Returning no preview also handles cyclic inline data. */
export function exampleCode(example: unknown): string | undefined {
  return exampleCodeResult(example).code;
}
