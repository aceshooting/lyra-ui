import { safeKey } from './json-admission.js';
import { parsePointer } from './references.js';
import { validateSchema } from './schema.js';
import type { JsonObject, JsonPrimitive, JsonValue, LyraGenCatalog, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

/** Options for deterministic sample data. The same seed, catalog and inputs always give the same JSON. */
export interface LyraGenMockOptions {
  /** Any finite integer; defaults to 1. */
  readonly seed?: number;
  /** Item count used for arrays that declare no `minItems` (clamped to the declared bounds); default 4. */
  readonly itemCount?: number;
  /** Views whose node reads define the shape of a query that declares no `result` schema. */
  readonly view?: LyraGenView;
}

/** Request shape the mock query provider accepts; structurally the `lr-gen-view` query request. */
export interface LyraGenMockQueryRequest {
  readonly name: string;
  readonly params: JsonValue;
  readonly nodeId?: string;
}

const MAX_DEPTH = 8;
const MAX_ITEMS = 50;
const WORDS = ['alpha', 'bravo', 'delta', 'ember', 'fjord', 'grove', 'harbor', 'indigo', 'juniper', 'kestrel', 'lumen', 'meadow'];

function hashSeed(seed: number, context: string): number {
  let hash = (Math.trunc(Number.isFinite(seed) ? seed : 1) | 0) ^ 0x9e3779b9;
  for (let index = 0; index < context.length; index++) hash = Math.imul(hash ^ context.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}
/** Small deterministic PRNG (mulberry32); returns floats in [0, 1). */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const finite = (value: unknown, fallback: number): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const pick = <T>(items: readonly T[], random: () => number): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))]!;
const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function sampleString(schema: { readonly minLength?: number; readonly maxLength?: number }, random: () => number): string {
  const min = Math.max(0, Math.trunc(finite(schema.minLength, 0)));
  const max = Math.max(min, Math.trunc(finite(schema.maxLength, 64)));
  if (max === 0) return '';
  const target = Math.min(max, Math.max(min, 1, 6 + Math.floor(random() * 9)));
  let text = '';
  while (text.length < target) text += `${text ? ' ' : ''}${pick(WORDS, random)}`;
  return text.slice(0, target).replace(/ $/, 'x');
}
function sampleNumber(schema: { readonly type: string; readonly minimum?: number; readonly maximum?: number }, random: () => number): number {
  const integer = schema.type === 'integer';
  let low = finite(schema.minimum, finite(schema.maximum, 100) < 0 ? finite(schema.maximum, 0) - 100 : 0);
  let high = finite(schema.maximum, Math.max(low, 0) + 100);
  if (integer) { low = Math.ceil(low); high = Math.floor(high); }
  if (high < low) high = low;
  const raw = low + random() * (high - low);
  if (integer) return Math.min(high, Math.max(low, Math.round(raw)));
  const rounded = Math.round(raw * 100) / 100;
  return Math.min(high, Math.max(low, Number.isFinite(rounded) ? rounded : raw));
}

const KEY_CHARACTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** A key of `min` to `max` characters: `k0`, `k1` and so on where they fit, else as many characters as there is room for. */
function sampleKey(index: number, min: number, max: number): string {
  const plain = `k${index}`;
  if (plain.length <= max) return plain.padEnd(min, 'x');
  let key = '';
  for (let rest = index; key.length < max; rest = Math.floor(rest / KEY_CHARACTERS.length)) {
    // The last place holds all that is left: past the plain characters, one CJK ideograph.
    const place = key.length === max - 1 ? rest : rest % KEY_CHARACTERS.length;
    key += KEY_CHARACTERS[place] ?? String.fromCharCode(0x4e00 + place - KEY_CHARACTERS.length);
  }
  return key;
}

/** Values a list key of this schema can take, in a fixed order; not all of them are valid. */
function* keyCandidates(schema: LyraGenSchema): Generator<JsonPrimitive> {
  const shape = schema as unknown as Record<string, unknown>;
  if (Array.isArray(shape['enum'])) yield* shape['enum'] as readonly JsonPrimitive[];
  else if (Array.isArray(shape['anyOf'])) for (const variant of shape['anyOf'] as readonly LyraGenSchema[]) yield* keyCandidates(variant);
  else if (shape['type'] === 'number' || shape['type'] === 'integer') {
    const low = Math.ceil(finite(shape['minimum'], 0));
    for (let index = 0; index < MAX_ITEMS; index++) yield low + index;
    const high = Math.min(low - 1, Math.floor(finite(shape['maximum'], low - 1)));
    for (let index = 0; index < MAX_ITEMS; index++) yield high - index;
  } else if (shape['type'] === 'string') {
    for (let index = 0; index < MAX_ITEMS; index++) yield `item-${index}`;
    const min = Math.max(1, Math.trunc(finite(shape['minLength'], 1)));
    for (let index = 0; index < MAX_ITEMS; index++) yield sampleKey(index, min, Math.max(min, Math.trunc(finite(shape['maxLength'], 64))));
  }
}
/** Up to `count` distinct list keys that every property reading the key accepts. */
function repeatKeys(schemas: readonly LyraGenSchema[], count: number): JsonPrimitive[] {
  const keys = new Set<JsonPrimitive>();
  // Each schema is asked: the range they share can begin far from where the first one begins.
  for (const schema of schemas) for (const value of keyCandidates(schema)) {
    if (keys.size >= count) return [...keys];
    if (value !== '' && (typeof value === 'string' || Number.isSafeInteger(value)) && schemas.every(other => validateSchema(value, other).ok)) keys.add(value);
  }
  return [...keys];
}

function sample(schema: LyraGenSchema | undefined, random: () => number, options: Required<Pick<LyraGenMockOptions, 'itemCount'>>, depth: number): JsonValue {
  if (!schema || depth > MAX_DEPTH) return null;
  const shape = schema as unknown as Record<string, unknown>;
  if (Array.isArray(shape['enum']) && shape['enum'].length) return pick(shape['enum'] as readonly JsonPrimitive[], random);
  if (Array.isArray(shape['anyOf'])) {
    const variants = (shape['anyOf'] as readonly LyraGenSchema[]).filter(variant => (variant as { type?: string }).type !== 'null');
    const chosen = variants.length ? pick(variants, random) : (shape['anyOf'] as readonly LyraGenSchema[])[0];
    return sample(chosen, random, options, depth + 1);
  }
  switch (shape['type']) {
    // Sample words rarely satisfy a pattern, so a patterned string uses its declared default when it has one.
    case 'string': return typeof shape['pattern'] === 'string' && typeof shape['default'] === 'string' ? shape['default'] : sampleString(shape, random);
    case 'number': case 'integer': return sampleNumber(shape as { type: string }, random);
    case 'boolean': return random() < 0.5;
    case 'null': return null;
    case 'array': {
      const min = Math.max(0, Math.trunc(finite(shape['minItems'], 0)));
      const max = Math.min(MAX_ITEMS, Math.max(min, Math.trunc(finite(shape['maxItems'], MAX_ITEMS))));
      const count = Math.min(max, Math.max(min, Math.trunc(finite(options.itemCount, 4))));
      return Array.from({ length: count }, () => sample(shape['items'] as LyraGenSchema, random, options, depth + 1));
    }
    case 'object': {
      const properties = isPlain(shape['properties']) ? shape['properties'] as Record<string, LyraGenSchema> : {};
      const out: Record<string, JsonValue> = {};
      for (const key of Object.keys(properties)) setOwn(out, key, sample(properties[key], random, options, depth + 1));
      const extra = shape['additionalProperties'];
      if (isPlain(extra)) {
        const names = isPlain(shape['propertyNames']) ? shape['propertyNames'] : {};
        // The empty name is used only where no other one fits.
        const minName = Math.max(names['maxLength'] === 0 ? 0 : 1, Math.trunc(finite(names['minLength'], 0)));
        const maxName = Math.max(minName, Math.trunc(finite(names['maxLength'], 8)));
        const needed = Math.min(finite(shape['maxProperties'], 16), Math.max(0, Math.trunc(finite(shape['minProperties'], 0))));
        for (let index = 0; Object.keys(out).length < needed && index < 10_000; index++) {
          const key = sampleKey(index, minName, maxName);
          if (!Object.hasOwn(out, key)) setOwn(out, key, sample(extra as unknown as LyraGenSchema, random, options, depth + 1));
        }
      }
      return out as JsonObject;
    }
    default: return null;
  }
}

/** Writes an own property without running a setter, so no key can reach a prototype. */
function setOwn(target: Record<string, JsonValue>, key: string, value: JsonValue): void {
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
}

/** Write `value` at `pointer` inside `root`, creating containers on the way; numeric segments make arrays. Returns the (possibly new) root. */
function writeAt(root: JsonValue | undefined, pointer: string, value: JsonValue): JsonValue | undefined {
  const parsed = parsePointer(pointer);
  if (!parsed.ok) return root;
  const parts = parsed.value;
  if (!parts.length) return value;
  const fresh = (part: string): Record<string, JsonValue> | JsonValue[] => /^\d+$/.test(part) ? [] : {};
  let container = (root !== null && typeof root === 'object' ? root : fresh(parts[0]!)) as Record<string, JsonValue> | JsonValue[];
  const top = container;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!;
    if (!safeKey(part)) return root;
    const last = index === parts.length - 1;
    const bag = container as Record<string, JsonValue>;
    if (Array.isArray(container)) {
      // Arrays take `-` (append) or an index below the item ceiling; earlier missing items are filled
      // with null, so a pointer can neither leave holes nor force a huge sparse array.
      const position = part === '-' ? container.length : /^(?:0|[1-9]\d*)$/u.test(part) ? Number(part) : -1;
      if (position < 0 || position >= MAX_ITEMS) return root;
      while (container.length < position) container.push(null);
      if (last) { container[position] = value; break; }
      const existing = position < container.length ? container[position] : undefined;
      const child = existing !== null && typeof existing === 'object' ? existing : fresh(parts[index + 1]!);
      container[position] = child;
      container = child as Record<string, JsonValue> | JsonValue[];
      continue;
    }
    if (last) { setOwn(bag, part, value); break; }
    const existing = Object.hasOwn(bag, part) ? bag[part] : undefined;
    const child = existing !== null && typeof existing === 'object' ? existing : fresh(parts[index + 1]!);
    setOwn(bag, part, child);
    container = child as Record<string, JsonValue> | JsonValue[];
  }
  return top;
}
interface Reads { readonly pointer: string; readonly schema: LyraGenSchema | undefined }

function propertySchema(catalog: LyraGenCatalog, node: LyraGenNode, property: string): LyraGenSchema | undefined {
  const component = Object.hasOwn(catalog.components, node.type) ? catalog.components[node.type] : undefined;
  return component && Object.hasOwn(component.properties, property) ? component.properties[property] : undefined;
}
function walk(node: LyraGenNode, visit: (node: LyraGenNode) => void, depth = 0): void {
  if (depth > 64) return;
  visit(node);
  for (const child of node.children ?? []) walk(child, visit, depth + 1);
}

/**
 * Build the data object a node set reads: each `liveReads` pointer receives a value satisfying the
 * target property's schema, and a `repeat` receives an array whose items satisfy the template's
 * `itemReads` and carry unique `key` values.
 */
function buildReads(nodes: readonly LyraGenNode[], catalog: LyraGenCatalog, random: () => number, options: Required<Pick<LyraGenMockOptions, 'itemCount'>>): JsonValue {
  let data: JsonValue | undefined;
  const reads = (node: LyraGenNode): readonly Reads[] => Object.entries(node.liveReads ?? {}).map(([property, pointer]) => ({ pointer, schema: propertySchema(catalog, node, property) }));
  for (const node of nodes) {
    for (const read of reads(node)) data = writeAt(data, read.pointer, sample(read.schema, random, options, 0));
    const repeat = node.repeat;
    const template = node.children?.[0];
    if (repeat && repeat.from !== 'state' && template) {
      const max = Math.min(MAX_ITEMS, Math.max(1, Math.trunc(finite(repeat.max, MAX_ITEMS))));
      const count = Math.min(max, Math.max(1, Math.trunc(finite(options.itemCount, 4))));
      const items: JsonValue[] = [];
      const keySchemas = new Set<LyraGenSchema>();
      walk(template, member => {
        for (const [property, pointer] of Object.entries(member.itemReads ?? {})) {
          const schema = pointer === repeat.key ? propertySchema(catalog, member, property) : undefined;
          if (schema) keySchemas.add(schema);
        }
      });
      // A property that shows the key needs one of its own type; fewer items are better than a wrong value.
      const keys = repeatKeys([...keySchemas], count);
      for (let index = 0; index < count; index++) {
        let item: JsonValue | undefined;
        // Item reads anywhere in the template subtree, not only on its root, read the same item.
        walk(template, member => {
          for (const [property, pointer] of Object.entries(member.itemReads ?? {})) item = writeAt(item, pointer, sample(propertySchema(catalog, member, property), random, options, 0));
        });
        if (index > 0 && keys.length > 0 && index >= keys.length) break;
        item = writeAt(item, repeat.key, keys[index] ?? (repeat.key === '' ? index : `item-${index}`)) ?? item;
        items.push(item ?? {});
      }
      data = writeAt(data, repeat.items, items);
    }
  }
  return data ?? {};
}

/**
 * Deterministic sample result for a declared catalog query: it satisfies the query's `result`
 * schema (lengths, ranges, item counts and enums). A query without a `result` schema takes its
 * shape from `options.view` (the nodes that display it) and is otherwise an empty object.
 * Returns `undefined` for an undeclared query name.
 */
export function mockQueryResult(catalog: LyraGenCatalog, queryName: string, _params: JsonValue = {}, options: LyraGenMockOptions = {}): JsonValue | undefined {
  const definition = catalog.queries && Object.hasOwn(catalog.queries, queryName) ? catalog.queries[queryName] : undefined;
  if (!definition) return undefined;
  const random = createRandom(hashSeed(options.seed ?? 1, `query:${queryName}`));
  const settings = { itemCount: options.itemCount ?? 4 };
  if (definition.result) return sample(definition.result, random, settings, 0);
  if (!options.view) return {};
  const nodes: LyraGenNode[] = [];
  walk(options.view.root, node => { if (node.dataQuery?.name === queryName) nodes.push(node); });
  return buildReads(nodes, catalog, random, settings);
}

/**
 * Deterministic sample for `lr-gen-view.liveData`: covers the pointers read by every node without a
 * `dataQuery` (`liveReads`, live `repeat` lists and their `itemReads`), shaped by the target property
 * schemas, so a generated dashboard renders with plausible values and no backend.
 */
export function mockLiveData(view: LyraGenView, catalog: LyraGenCatalog, options: LyraGenMockOptions = {}): JsonValue {
  const random = createRandom(hashSeed(options.seed ?? 1, `live:${view.surfaceId}`));
  const nodes: LyraGenNode[] = [];
  walk(view.root, node => { if (!node.dataQuery) nodes.push(node); });
  return buildReads(nodes, catalog, random, { itemCount: options.itemCount ?? 4 });
}

/** A query provider compatible with `lr-gen-view.queryProvider`; undeclared queries reject. */
export function createMockQueryProvider(catalog: LyraGenCatalog, options: LyraGenMockOptions & { readonly latencyMs?: number } = {}): (request: LyraGenMockQueryRequest & { readonly signal?: AbortSignal }) => Promise<JsonValue> {
  return async request => {
    if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const delay = Math.max(0, Math.min(10_000, finite(options.latencyMs, 0)));
    if (delay) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort!: () => void;
      try {
        await new Promise<void>((resolve, reject) => {
          onAbort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
          request.signal?.addEventListener('abort', onAbort, { once: true });
          timer = setTimeout(resolve, delay);
        });
      } finally {
        // A delay that completes normally must not leave its listener on a long-lived signal.
        request.signal?.removeEventListener('abort', onAbort);
      }
    }
    if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const result = mockQueryResult(catalog, request.name, request.params, options);
    if (result === undefined) throw new TypeError('The query is not declared by the catalog.');
    return result;
  };
}
