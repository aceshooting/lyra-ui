import { isSnapshotArrayIndex as isArrayIndex } from '../../../internal/structured-snapshot.js';
import {
  ARRAY_SCHEMA_BRANCH_KEYS,
  RECORD_SCHEMA_BRANCH_KEYS,
  SINGLE_SCHEMA_BRANCH_KEYS,
  asSchemaNode,
  droppedKeysOf,
  isBooleanSchema,
  isPlainSchemaRecord,
} from './schema-viewer-snapshot.js';
import { clipText, constraintValue, formatConstraintList, nameText, requiredList, unmatchedRequired } from './schema-viewer-values.js';
import type { JsonSchemaNode } from './schema-viewer-types.js';

const MAX_REF_HOPS = 16;
const MAX_OMITTED_KEYWORDS = 100;

const SCALAR_KEYWORDS = [
  'format', 'pattern', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties',
] as const;
const CONDITION_KEYWORDS = ['not', 'if', 'then', 'else'] as const;
const IDENTITY_KEYWORDS = ['title', '$id', '$schema', '$comment'] as const;
const HANDLED_SCHEMA_KEYWORDS: ReadonlySet<string> = new Set([
  ...SCALAR_KEYWORDS, ...IDENTITY_KEYWORDS,
  ...RECORD_SCHEMA_BRANCH_KEYS, ...SINGLE_SCHEMA_BRANCH_KEYS, ...ARRAY_SCHEMA_BRANCH_KEYS,
  '$ref', 'type', 'description', 'required', 'deprecated', 'uniqueItems',
  'enum', 'const', 'default', 'examples',
]);

/** Keywords that leave the accepted values as they are. */
const NEUTRAL_KEYWORDS: ReadonlySet<string> = new Set([
  ...IDENTITY_KEYWORDS, '$ref', '$defs', 'definitions', 'description', 'default', 'examples', 'deprecated',
]);

/** Whether nothing on the node itself narrows the values that its reference accepts. */
export const isUnconstrained = (schema: JsonSchemaNode): boolean =>
  Object.keys(schema).every((key) => NEUTRAL_KEYWORDS.has(key));

/** Definitions belong to the record that declares them; a reference does not bring them along. */
const isDefinitionsKeyword = (key: string): boolean => key === '$defs' || key === 'definitions';

/** Whether the viewer has a place for `value` under the standard keyword `key`. */
function isShownKeyword(key: string, value: unknown): boolean {
  if (value === undefined || !HANDLED_SCHEMA_KEYWORDS.has(key)) return false;
  if (RECORD_SCHEMA_BRANCH_KEYS.has(key)) return isPlainSchemaRecord(value);
  if (ARRAY_SCHEMA_BRANCH_KEYS.has(key)) return Array.isArray(value);
  switch (key) {
    case 'items':
      return typeof value === 'boolean' || Array.isArray(value) || isPlainSchemaRecord(value);
    case 'additionalProperties': case 'not': case 'if': case 'then': case 'else':
      return typeof value === 'boolean' || isPlainSchemaRecord(value);
    case 'title': case '$id': case '$schema': case '$comment':
      return typeof value === 'string';
    case 'description': case '$ref':
      return typeof value === 'string' && value !== '';
    case 'type':
      return Array.isArray(value)
        ? value.length > 0 && value.every((entry) => typeof entry === 'string' && entry !== '')
        : typeof value === 'string' && value !== '';
    case 'required':
      return Array.isArray(value);
    case 'enum': case 'examples':
      return Array.isArray(value);
    case 'deprecated': case 'uniqueItems':
      return typeof value === 'boolean';
    case 'const': case 'default':
      return true;
    default:
      return value !== null;
  }
}

/** The value a node shows for `key`: its own, or else the one on the target of its reference. */
export function readKeyword(key: string, schema: JsonSchemaNode, target?: JsonSchemaNode): unknown {
  if (Object.hasOwn(schema, key) && isShownKeyword(key, schema[key])) return schema[key];
  return target && !isDefinitionsKeyword(key) && Object.hasOwn(target, key) && isShownKeyword(key, target[key])
    ? target[key]
    : undefined;
}

/** The type badge text: usable names of a partly malformed list still show. A schema that states no
 *  type gets none, because keywords such as `properties` do not restrict other types. */
export function schemaTypeText(schema: JsonSchemaNode, target?: JsonSchemaNode): string {
  const raw = readKeyword('type', schema, target) ?? schema.type ?? target?.type;
  const names = (Array.isArray(raw) ? raw : [raw]) as readonly unknown[];
  return names.filter((entry): entry is string => typeof entry === 'string' && entry !== '').map(nameText).join(' | ');
}

function resolveLocalRefPointer(root: JsonSchemaNode, ref: string): JsonSchemaNode | undefined {
  if (ref === '#') return root;
  if (!ref.startsWith('#/') || ref.length > 4096) return undefined;
  let target: unknown = root;
  try {
    for (const token of decodeURIComponent(ref.slice(2)).split('/')) {
      const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
      if (Array.isArray(target)) {
        target = isArrayIndex(key) ? target[Number(key)] : undefined;
        continue;
      }
      if (!isPlainSchemaRecord(target)) return undefined;
      target = Object.hasOwn(target, key) ? target[key] : undefined;
    }
  } catch {
    return undefined;
  }
  return asSchemaNode(target);
}

/** One followed reference: the pointer as written, and the schema it leads to. */
interface SchemaRefHop {
  readonly pointer: string;
  readonly schema: JsonSchemaNode;
}

export interface ResolvedSchemaReference {
  readonly target?: JsonSchemaNode;
  readonly circular: boolean;
  readonly hops: readonly SchemaRefHop[];
}

export function resolveSchemaReference(
  root: JsonSchemaNode | null,
  schema: JsonSchemaNode,
  ancestors: ReadonlySet<object>,
): ResolvedSchemaReference {
  const hops: SchemaRefHop[] = [];
  let current = schema;
  while (root && hops.length < MAX_REF_HOPS) {
    const pointer = current.$ref;
    if (typeof pointer !== 'string' || (pointer !== '#' && !pointer.startsWith('#/'))) break;
    const next = resolveLocalRefPointer(root, pointer);
    if (!next) break;
    if (next === schema || ancestors.has(next) || hops.some((hop) => hop.schema === next)) {
      return { circular: true, hops };
    }
    hops.push({ pointer, schema: next });
    current = next;
  }
  return { target: hops.at(-1)?.schema, circular: false, hops };
}

export interface SchemaChild {
  readonly name: string;
  readonly node: JsonSchemaNode;
  readonly path: string;
  /** Set for a property, whose name may be listed in `required`. */
  readonly property?: string;
}

function pointerSegment(value: string): string {
  return value.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Names that the branches of other keywords carry, and the prefix that tells a property from them. */
const BRANCH_NAME = /^(?:(?:not|if|then|else|items|additionalProperties)$|(?:items|allOf|anyOf|oneOf|patternProperties)\[|(?:properties|\$defs|definitions)\/)/;

const propertyText = (key: string): string => `${BRANCH_NAME.test(key) ? 'properties/' : ''}${nameText(key)}`;

function* recordChildren(
  keyword: string,
  map: unknown,
  path: string,
  describe: (key: string) => { name: string; property?: string },
): Generator<SchemaChild> {
  if (!isPlainSchemaRecord(map)) return;
  for (const key in map) {
    if (!Object.hasOwn(map, key)) continue;
    const node = asSchemaNode(map[key]);
    if (node) yield { ...describe(key), node, path: `${path}/${keyword}/${pointerSegment(key)}` };
  }
}

function* listChildren(keyword: string, list: unknown, path: string): Generator<SchemaChild> {
  if (!Array.isArray(list)) return;
  for (const key of Object.keys(list)) {
    if (!isArrayIndex(key)) continue;
    const node = asSchemaNode(list[Number(key)]);
    if (node) yield { name: `${keyword}[${key}]`, node, path: `${path}/${keyword}/${key}` };
  }
}

/** The child nodes of a schema in display order, read one at a time so a caller can stop early. */
export function* schemaChildren(
  schema: JsonSchemaNode,
  target: JsonSchemaNode | undefined,
  path: string,
): Generator<SchemaChild> {
  yield* recordChildren('properties', readKeyword('properties', schema, target), path, (key) => ({ name: propertyText(key), property: key }));
  yield* recordChildren('patternProperties', readKeyword('patternProperties', schema, target), path, (key) => ({
    name: `patternProperties[${nameText(key)}]`,
  }));
  const additional = readKeyword('additionalProperties', schema, target);
  if (isPlainSchemaRecord(additional)) {
    yield { name: 'additionalProperties', node: additional, path: `${path}/additionalProperties` };
  }
  for (const keyword of ARRAY_SCHEMA_BRANCH_KEYS) {
    yield* listChildren(keyword, readKeyword(keyword, schema, target), path);
  }
  for (const keyword of CONDITION_KEYWORDS) {
    const branch = readKeyword(keyword, schema, target);
    if (isPlainSchemaRecord(branch)) yield { name: keyword, node: branch, path: `${path}/${keyword}` };
  }
  const items = readKeyword('items', schema, target);
  const single = asSchemaNode(items);
  if (single) yield { name: 'items', node: single, path: `${path}/items` };
  else yield* listChildren('items', items, path);
  for (const keyword of ['$defs', 'definitions']) {
    yield* recordChildren(keyword, readKeyword(keyword, schema), path, (key) => ({ name: `${keyword}/${nameText(key)}` }));
  }
}

/**
 * Walks a selected JSON Pointer through the same branches `schemaChildren()` lists, within
 * `maxDepth`. Returns every path from the root to the selected node, or an empty set when there is
 * no selection or it does not lead to a node.
 */
export function selectionPathChain(
  root: JsonSchemaNode,
  selectedPath: string | null,
  maxDepth: number,
): ReadonlySet<string> {
  if (selectedPath == null) return new Set();
  if (selectedPath === '') return new Set(['']);
  if (!selectedPath.startsWith('/')) return new Set();
  const segments = selectedPath.split('/').slice(1);
  const chain = new Set<string>(['']);
  const visited = new Set<object>([root]);
  let node = root;
  let path = '';
  let depth = 0;
  let index = 0;
  while (index < segments.length) {
    if (depth >= maxDepth || isBooleanSchema(node)) return new Set();
    const { target: resolved } = resolveSchemaReference(root, node, visited);
    const target = isBooleanSchema(resolved) ? undefined : resolved;
    const keyword = segments[index]!;
    const value = readKeyword(keyword, node, target);
    let next: JsonSchemaNode | undefined;
    let consumed = 1;
    if (RECORD_SCHEMA_BRANCH_KEYS.has(keyword) || Array.isArray(value)) {
      const segment = segments[index + 1];
      const key = segment === undefined || (Array.isArray(value) && !isArrayIndex(segment))
        ? undefined
        : segment.replace(/~1/g, '/').replace(/~0/g, '~');
      if (key !== undefined && value !== undefined && Object.hasOwn(value as object, key)) {
        next = asSchemaNode((value as Record<string, unknown>)[key]);
      }
      consumed = 2;
    } else if (keyword === 'items') {
      next = asSchemaNode(value);
    } else if (SINGLE_SCHEMA_BRANCH_KEYS.has(keyword) && isPlainSchemaRecord(value)) {
      next = value;
    }
    if (!next || visited.has(next)) return new Set();
    // The boolean schemas are shared records, so they never mark a cycle.
    if (!isBooleanSchema(next)) visited.add(next);
    if (target) visited.add(target);
    node = next;
    path += `/${segments.slice(index, index + consumed).join('/')}`;
    chain.add(path);
    depth += 1;
    index += consumed;
  }
  // Every step appended exactly the segments it consumed, so `path` now spells the selection.
  return chain;
}

/** One text row per recognized keyword that has no element of its own. */
export function constraintRows(
  schema: JsonSchemaNode,
  target: JsonSchemaNode | undefined,
  options: { readonly titleIsName: boolean; readonly childrenShown: boolean },
): string[] {
  const rows: string[] = [];
  const read = (key: string): unknown => readKeyword(key, schema, target);
  const addValue = (key: string): void => {
    const value = read(key);
    if (value !== undefined) rows.push(`${key}: ${constraintValue(value)}`);
  };
  const addList = (key: string): void => {
    const value = read(key);
    if (Array.isArray(value)) rows.push(`${key}: ${formatConstraintList(value)}`);
  };
  SCALAR_KEYWORDS.forEach(addValue);
  addValue('uniqueItems');
  addValue('deprecated');
  for (const key of ['additionalProperties', ...CONDITION_KEYWORDS]) {
    if (typeof read(key) === 'boolean') addValue(key);
  }
  // Without an entry there is no node below, although an empty anyOf or oneOf accepts nothing.
  for (const key of ARRAY_SCHEMA_BRANCH_KEYS) {
    const branches = read(key);
    if (Array.isArray(branches) && Object.keys(branches).length === 0 && droppedKeysOf(branches).length === 0) addList(key);
  }
  addList('enum');
  addValue('const');
  addValue('default');
  addList('examples');
  // A listed name with a property below carries its badge there; the others have no other place.
  const required = read('required');
  if (Array.isArray(required)) {
    const properties = options.childrenShown ? (read('properties') as object | undefined) : undefined;
    const unmatched = unmatchedRequired(required, properties);
    if (unmatched.length > 0) rows.push(`required: ${formatConstraintList(unmatched)}`);
  }
  if (typeof schema.$ref === 'string' && schema.$ref) rows.push(`$ref: ${clipText(schema.$ref)}`);
  for (const key of IDENTITY_KEYWORDS) {
    if (key !== 'title' || !options.titleIsName) addValue(key);
  }
  return rows;
}

const unusableEntryCache = new WeakMap<object, readonly string[]>();

/** The entries of a map or list of schemas that are not schemas, read once per snapshot. */
function unusableEntries(container: object): readonly string[] {
  let names = unusableEntryCache.get(container);
  if (!names) {
    const list = Array.isArray(container);
    const found = [...droppedKeysOf(container)];
    for (const key in container) {
      if (!Object.hasOwn(container, key)) continue;
      const value = (container as Record<string, unknown>)[key];
      if (value !== undefined && ((list && !isArrayIndex(key)) || !asSchemaNode(value))) found.push(key);
    }
    unusableEntryCache.set(container, names = found);
  }
  return names;
}

const isSchemaContainer = (key: string, value: unknown): value is object =>
  RECORD_SCHEMA_BRANCH_KEYS.has(key) || ARRAY_SCHEMA_BRANCH_KEYS.has(key) || (key === 'items' && Array.isArray(value));

/**
 * Names everything on a node that no other part of it shows: unknown keywords, standard keywords
 * with an unusable value, single unusable entries (`properties/name`), and keywords of a referenced
 * schema that the node overrides or passes over (`#/$defs/name/keyword`). Standard keywords come
 * first, so unknown ones cannot push them past the ceiling.
 */
export function collectOmittedKeywords(
  schema: JsonSchemaNode,
  target: JsonSchemaNode | undefined,
  hops: readonly SchemaRefHop[],
): { keywords: string[]; overflow: number } {
  const standard: string[] = [];
  const unknown: string[] = [];
  let count = 0;
  const add = (key: string, name: string): void => {
    count += 1;
    const names = HANDLED_SCHEMA_KEYWORDS.has(key) ? standard : unknown;
    if (names.length < MAX_OMITTED_KEYWORDS) names.push(name);
  };
  const inspect = (record: JsonSchemaNode, prefix: string, isShown: (key: string, value: unknown) => boolean): void => {
    for (const key in record) {
      if (!Object.hasOwn(record, key)) continue;
      const value = record[key];
      if (value === undefined || (key === 'description' && value === '')) continue;
      if (!isShown(key, value)) {
        add(key, `${prefix}${nameText(pointerSegment(key))}`);
        continue;
      }
      if (key === 'required' && !requiredList(value as readonly unknown[]).wellFormed) add(key, `${prefix}${key}`);
      if (!isSchemaContainer(key, value)) continue;
      for (const entry of unusableEntries(value)) add(key, `${prefix}${key}/${nameText(pointerSegment(entry))}`);
    }
    for (const key of droppedKeysOf(record)) add(key, `${prefix}${nameText(pointerSegment(key))}`);
  };
  inspect(schema, '', isShownKeyword);
  for (const [index, hop] of hops.entries()) {
    if (isBooleanSchema(hop.schema)) continue;
    const followed = index < hops.length - 1 || hop.schema !== target;
    inspect(hop.schema, `${clipText(hop.pointer)}/`, (key, value) =>
      key === '$ref' ? followed : Object.is(readKeyword(key, schema, target), value));
  }
  const keywords = [...standard, ...unknown].slice(0, MAX_OMITTED_KEYWORDS);
  return { keywords, overflow: count - keywords.length };
}
