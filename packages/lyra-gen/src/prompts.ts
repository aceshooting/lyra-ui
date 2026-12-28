import { emitMarkup } from './authoring.js';
import { isContentUrlProperty } from './content-admission.js';
import { conditionallyRequiredName } from './accessible-name.js';
import { hasFieldBindings } from './binding-kinds.js';
import { findViewNode, own } from './json-bytes.js';
import { DEFAULT_LIMITS } from './schema.js';
import { columnFormat } from './catalogs/formatting.js';
import { numberFormat } from './catalogs/number-format.js';
import type { LyraGenFunctionRegistry } from './functions.js';
import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

function stable(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(key => {
    const entry = (value as Record<string, unknown>)[key];
    return entry !== undefined && typeof entry !== 'function';
  }).map(key => [key, stable((value as Record<string, unknown>)[key]) ]));
  throw new TypeError('Artifact contains a non-JSON value.');
}

/** Whether model-facing output also describes the role properties marked `hostState`. */
export interface LyraGenHostStateOptions {
  /**
   * Also describe the properties each role marks as `hostState` (runtime state such as `loading` or
   * `error` that the host sets). Default `false`: they are left out of model-facing output.
   */
  readonly includeHostState?: boolean;
}

/** The properties of a role that model-facing output leaves out. */
const hiddenProperties = (component: LyraGenComponent, includeHostState: boolean): ReadonlySet<string> =>
  new Set([...(component.hostOwned ?? []), ...(includeHostState ? [] : component.hostState ?? [])]);

/**
 * The properties a model may set: host-owned defaults and (unless included) host state leave out, and
 * a remaining default becomes the schema's `default` annotation unless the schema already carries one.
 */
function modelProperties(component: LyraGenComponent, includeHostState = false): Readonly<Record<string, LyraGenSchema>> {
  const owned = hiddenProperties(component, includeHostState);
  const defaults = component.defaults ?? {};
  return Object.fromEntries(Object.entries(component.properties).filter(([key]) => !owned.has(key)).map(([key, value]) =>
    [key, Object.hasOwn(defaults, key) && value.default === undefined ? { ...value, default: defaults[key]! } as LyraGenSchema : value]));
}

const PROPERTY_MEMBERS = ['props', 'reads', 'liveReads', 'itemReads', 'computes'] as const;

/** A node and its descendants with only the properties a model may set. */
function modelNode(node: LyraGenNode, catalog: LyraGenCatalog, includeHostState: boolean): LyraGenNode {
  const copy: Record<string, unknown> = { ...node };
  const component = own(catalog.components, node.type);
  const hidden = component && hiddenProperties(component, includeHostState);
  if (hidden?.size) for (const member of PROPERTY_MEMBERS) {
    const entries = Object.entries(node[member] ?? {});
    const kept = entries.filter(([name]) => !hidden.has(name));
    if (kept.length === entries.length) continue;
    if (kept.length) copy[member] = Object.fromEntries(kept);
    else delete copy[member];
  }
  if (node.children) copy['children'] = node.children.map(child => modelNode(child, catalog, includeHostState));
  return copy as unknown as LyraGenNode;
}

/** Reviewed asset URLs are host data the model never needs; sink origins stay. */
function withoutReviewedUrls(sinks: NonNullable<LyraGenComponent['urlSinks']>): JsonObject {
  return Object.fromEntries(Object.entries(sinks).map(([key, { urls: _urls, ...sink }]) => [key, sink])) as JsonObject;
}

/** Portable catalog metadata contains no loaders, functions, or import instructions; host-state properties need `includeHostState`. */
export function exportCatalogArtifact(catalog: LyraGenCatalog, options: LyraGenHostStateOptions = {}): JsonObject {
  // Host-only properties are adapter output, never generated content, so prompts never name them.
  const components = Object.fromEntries(Object.entries(catalog.components).map(([role, component]) =>
    [role, Object.fromEntries(Object.entries(component).filter(([key]) => key !== 'hostProperties' && key !== 'elementProperties' && key !== 'defaults' && key !== 'hostOwned' && key !== 'hostState' && key !== 'displayData' && key !== 'initialProperties').map(([key, value]) => [key, key === 'urlSinks' ? withoutReviewedUrls(component.urlSinks!) : key === 'properties' ? modelProperties(component, options.includeHostState === true) : key === 'required' ? component.required!.filter(name => !component.hostOwned?.includes(name)) : value]))]));
  return stable({ format: 'lyra-gen-catalog', formatVersion: '1', id: catalog.id, version: catalog.version, components, actions: catalog.actions ?? {}, ...(catalog.queries ? { queries: catalog.queries } : {}) }) as JsonObject;
}

function schema(value: LyraGenSchema): JsonObject {
  const base = stable(value) as JsonObject;
  if ('anyOf' in value) return { ...base, anyOf: value.anyOf.map(schema) };
  if (value.type === 'array') return { ...base, items: schema(value.items) };
  if (value.type === 'object') {
    const properties = Object.fromEntries(Object.entries(value.properties).map(([key, child]) => [key, schema(child)]));
    if (typeof value.additionalProperties !== 'object') return { ...base, additionalProperties: false, properties };
    // An open map keeps its value schema and its width and key-length ceilings.
    return { ...base, additionalProperties: schema(value.additionalProperties), properties, propertyNames: { ...(base['propertyNames'] as JsonObject), type: 'string' } };
  }
  return base;
}

/** A searchable entry for one generation role enabled in the supplied catalog. */
export interface LyraGenCatalogRoleSummary {
  readonly role: string;
  readonly summary: string;
  /** String values accepted by this role's `type` property, such as `pie` for `series-chart`. */
  readonly aliases: readonly string[];
  /** With a `query`: which fields matched, best first. */
  readonly matchedBy?: readonly ('role' | 'alias' | 'summary')[];
}

export interface LyraGenCatalogRoleListOptions {
  /**
   * Case-insensitive search words. Entries are ranked by role name, alias and summary matches and
   * entries with no match are left out; without a query every role is listed alphabetically.
   */
  readonly query?: string;
  /** Keep at most this many entries (a positive integer). */
  readonly limit?: number;
}

/** Roles by `type` alias (lower case), in role order. */
function aliasIndex(catalog: LyraGenCatalog): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const role of Object.keys(catalog.components).sort()) {
    for (const value of catalog.components[role]!.properties['type']?.enum ?? []) {
      if (typeof value !== 'string') continue;
      const key = value.toLowerCase();
      const roles = index.get(key) ?? [];
      if (!roles.includes(role)) roles.push(role);
      index.set(key, roles);
    }
  }
  return index;
}

/** List enabled roles without embedding their schemas or examples in a model prompt; `options.query` ranks by role, alias and summary. */
export function listCatalogRoles(catalog: LyraGenCatalog, options: LyraGenCatalogRoleListOptions = {}): readonly LyraGenCatalogRoleSummary[] {
  const { query, limit } = options;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) throw new RangeError('The role list limit must be a positive integer.');
  const entries = Object.keys(catalog.components).sort().map((role): LyraGenCatalogRoleSummary => {
    const component = catalog.components[role]!;
    return {
      role,
      summary: component.useWhen ?? component.description ?? '',
      aliases: (component.properties['type']?.enum ?? []).filter((value): value is string => typeof value === 'string'),
    };
  });
  const words = typeof query === 'string' ? query.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean) : [];
  if (!words.length) return limit === undefined ? entries : entries.slice(0, limit);
  const ranked = entries.map(entry => {
    const role = entry.role, aliases = entry.aliases.map(alias => alias.toLowerCase()), summary = entry.summary.toLowerCase();
    let score = 0;
    const by = new Set<'role' | 'alias' | 'summary'>();
    for (const word of words) {
      const hits: [number, 'role' | 'alias' | 'summary'][] = [];
      if (role === word) hits.push([100, 'role']); else if (role.startsWith(word)) hits.push([60, 'role']); else if (role.includes(word)) hits.push([40, 'role']);
      if (aliases.includes(word)) hits.push([80, 'alias']); else if (aliases.some(alias => alias.includes(word))) hits.push([30, 'alias']);
      if (summary.includes(word)) hits.push([10, 'summary']);
      for (const [points, field] of hits) { score += points; by.add(field); }
    }
    return { entry, score, by: (['role', 'alias', 'summary'] as const).filter(field => by.has(field)) };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  const result = ranked.map(item => ({ ...item.entry, matchedBy: item.by }));
  return limit === undefined ? result : result.slice(0, limit);
}

export interface LyraGenCatalogRoleOptions extends LyraGenHostStateOptions {
  /** Character ceiling for the compact JSON result. Defaults to 16384. */
  readonly maxCharacters?: number;
}

/**
 * Describe one role from the supplied catalog by its name or by a `type` alias such as `pie`
 * (case-insensitive; a role name wins over an alias). An alias that resolves to one role returns that
 * role's reference plus `requestedType` echoing the input; one that several roles share returns
 * `{ requestedType, ambiguous: true, candidates }` with the roles that accept it. The reference keeps
 * generation property schemas, child rules and authored examples without renderer tags, callbacks or
 * adapter properties. Unknown names and references exceeding the character ceiling throw a `RangeError`.
 */
export function describeCatalogRole(catalog: LyraGenCatalog, role: string, options: LyraGenCatalogRoleOptions = {}): JsonObject {
  const maxCharacters = options.maxCharacters ?? 16_384;
  if (!Number.isSafeInteger(maxCharacters) || maxCharacters < 1) throw new RangeError('The role reference needs a positive character budget.');
  const bounded = (value: unknown): JsonObject => {
    const reference = stable(value) as JsonObject;
    if (JSON.stringify(reference).length > maxCharacters) throw new RangeError('The role reference exceeds its character budget.');
    return reference;
  };
  let requestedType: string | undefined;
  if (!Object.hasOwn(catalog.components, role)) {
    const key = typeof role === 'string' ? role.trim().toLowerCase() : '';
    const named = Object.hasOwn(catalog.components, key) ? key : undefined;
    const roles = named === undefined ? aliasIndex(catalog).get(key) : undefined;
    if (named !== undefined) role = named;
    else if (roles?.length === 1) { requestedType = role; role = roles[0]!; }
    else if (roles && roles.length > 1) return bounded({ requestedType: role, ambiguous: true, candidates: roles });
    else throw new RangeError('The role is not in the supplied catalog.');
  }
  const component = catalog.components[role]!;
  return bounded({
    role,
    requestedType,
    description: component.description,
    useWhen: component.useWhen,
    properties: Object.fromEntries(Object.entries(modelProperties(component, options.includeHostState === true)).map(([name, value]) => [name, schema(value)])),
    required: (component.required ?? []).filter(name => !conditionallyRequiredName(component, name)),
    children: component.children ?? false,
    minChildren: component.minChildren,
    maxChildren: component.maxChildren,
    childLimits: component.childLimits,
    slots: component.slots ?? [],
    text: component.text ?? false,
    accessibleName: component.accessibleName,
    bindings: Object.keys(component.bindings ?? {}).sort(),
    examples: component.examples ?? [],
  });
}

export interface LyraGenJsonSchemaOptions extends LyraGenHostStateOptions {
  /**
   * Repeat every shared sub-schema in place instead of hoisting it into `$defs`. The hoisted default
   * expands to exactly this output; use it for consumers that cannot resolve local references.
   */
  readonly inline?: boolean;
  /** Restrict every `computes.fn` to this registry's function names instead of any string up to 64 characters. */
  readonly functions?: LyraGenFunctionRegistry;
}

// Keywords whose values are schemas, arrays of schemas or name-to-schema maps (JSON Schema 2020-12).
const SCHEMA_KEYWORDS = new Set(['items', 'additionalProperties', 'propertyNames', 'not', 'contains', 'if', 'then', 'else']);
const SCHEMA_LIST_KEYWORDS = new Set(['anyOf', 'allOf', 'oneOf', 'prefixItems']);
const SCHEMA_MAP_KEYWORDS = new Set(['properties', '$defs', 'patternProperties', 'dependentSchemas']);
// A reference costs about 20 serialized characters; repeats shorter than this stay inline.
const HOIST_MINIMUM_LENGTH = 40;

/** Hoist sub-schemas repeated at schema positions into `$defs`; expanding every added reference restores the input. */
function hoistRepeatedSchemas(root: JsonObject): JsonObject {
  const counts = new Map<string, number>();
  const children = (schema: JsonObject, visit: (child: JsonValue) => void): void => {
    for (const [key, value] of Object.entries(schema)) {
      if (SCHEMA_KEYWORDS.has(key)) visit(value);
      else if (SCHEMA_LIST_KEYWORDS.has(key) && Array.isArray(value)) value.forEach(visit);
      else if (SCHEMA_MAP_KEYWORDS.has(key) && value && typeof value === 'object' && !Array.isArray(value)) Object.values(value).forEach(visit);
    }
  };
  const count = (value: JsonValue): void => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const encoded = JSON.stringify(value);
    if (encoded.length >= HOIST_MINIMUM_LENGTH) counts.set(encoded, (counts.get(encoded) ?? 0) + 1);
    children(value as JsonObject, count);
  };
  children(root, count);
  const definitions = root['$defs'] as Record<string, JsonValue>;
  const names = new Map<string, string>();
  const hoisted: Record<string, JsonValue> = {};
  let next = 0;
  const rewriteChildren = (schema: JsonObject): JsonObject => Object.fromEntries(Object.entries(schema).map(([key, value]) => {
    if (SCHEMA_KEYWORDS.has(key)) return [key, rewrite(value)];
    if (SCHEMA_LIST_KEYWORDS.has(key) && Array.isArray(value)) return [key, value.map(rewrite)];
    if (SCHEMA_MAP_KEYWORDS.has(key) && value && typeof value === 'object' && !Array.isArray(value)) return [key, Object.fromEntries(Object.entries(value).map(([name, child]) => [name, rewrite(child)]))];
    return [key, value];
  }));
  const rewrite = (value: JsonValue): JsonValue => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const encoded = JSON.stringify(value);
    if ((counts.get(encoded) ?? 0) < 2) return rewriteChildren(value as JsonObject);
    let name = names.get(encoded);
    if (name === undefined) {
      do name = `_${next++}`; while (Object.hasOwn(definitions, name));
      names.set(encoded, name);
      hoisted[name] = rewriteChildren(value as JsonObject);
    }
    return { $ref: `#/$defs/${name}` };
  };
  const result = rewriteChildren(root) as Record<string, JsonValue>;
  return stable({ ...result, $defs: { ...(result['$defs'] as JsonObject), ...hoisted } }) as JsonObject;
}

/**
 * Standard JSON Schema for the structural envelope; runtime validation also checks cross-field rules.
 * Repeated sub-schemas (node members, shared property shapes) are hoisted into `$defs` and referenced
 * with `$ref`; pass `{ inline: true }` for the equivalent fully inlined schema.
 */
export function exportCatalogJsonSchema(catalog: LyraGenCatalog, options: LyraGenJsonSchemaOptions = {}): JsonObject {
  const inline = inlineCatalogJsonSchema(catalog, options.functions?.describe().map(entry => entry.name), options.includeHostState === true);
  return options.inline ? inline : hoistRepeatedSchemas(inline);
}

export interface LyraGenRootSchemaOptions extends LyraGenJsonSchemaOptions {
  /** Host fields next to `root` (for example a `title`), each a bounded schema. At most 16; `root` is reserved. */
  readonly extraProperties?: Readonly<Record<string, LyraGenSchema>>;
  /** Names from `extraProperties` the model must supply. */
  readonly extraRequired?: readonly string[];
}

/**
 * JSON Schema for a host that owns the view envelope: an object whose `root` is the generated root
 * node, plus any `extraProperties`. The catalog id, surface id and revision are not part of it.
 */
export function exportCatalogRootSchema(catalog: LyraGenCatalog, options: LyraGenRootSchemaOptions = {}): JsonObject {
  const extra = Object.entries(options.extraProperties ?? {});
  const required = options.extraRequired ?? [];
  if (extra.length > 16 || extra.some(([name]) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(name) || name === 'root') || required.some(name => !extra.some(([key]) => key === name)) || new Set(required).size !== required.length) throw new RangeError('Extra root fields need up to 16 distinct identifier names other than root.');
  const general = exportCatalogJsonSchema(catalog, { ...(options.inline === undefined ? {} : { inline: options.inline }), ...(options.functions === undefined ? {} : { functions: options.functions }), ...(options.includeHostState === undefined ? {} : { includeHostState: options.includeHostState }) });
  const root = (general['properties'] as JsonObject)['root']!;
  return stable({
    $schema: general['$schema'], title: 'Lyra generated root node', type: 'object', additionalProperties: false,
    properties: { root, ...Object.fromEntries(extra.map(([name, value]) => [name, schema(value)])) },
    required: ['root', ...required], $defs: general['$defs'],
  }) as JsonObject;
}

function inlineCatalogJsonSchema(catalog: LyraGenCatalog, functionNames?: readonly string[], includeHostState = false): JsonObject {
  const definitions: Record<string, JsonValue> = {};
  const action = Object.entries(catalog.actions ?? {}).sort(([a], [b]) => a < b ? -1 : 1).map(([name, definition]) => ({ type: 'object', additionalProperties: false, properties: { name: { const: name }, payload: schema(definition.payload) }, required: ['name'] }));
  for (const [role, component] of Object.entries(catalog.components).sort(([a], [b]) => a < b ? -1 : 1)) {
    const properties: Record<string, JsonValue> = {
      id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' },
      type: { const: role },
      props: { type: 'object', properties: Object.fromEntries(Object.entries(modelProperties(component, includeHostState)).map(([key, value]) => [key, schema(value)])), additionalProperties: false },
      slot: { type: 'string', maxLength: DEFAULT_LIMITS.maxStringLength },
    };
    if (component.text) properties['text'] = { type: 'string', maxLength: DEFAULT_LIMITS.maxStringLength };
    let childBounds: JsonObject | undefined;
    if (component.children) {
      const children = Array.isArray(component.children) ? component.children.map(child => ({ $ref: `#/$defs/${child}` })) : [{ $ref: '#/$defs/__lyra_gen_node' }];
      const counted = Object.entries(component.childLimits ?? {}).flatMap(([role, limit]): JsonObject[] => [{ contains: { $ref: `#/$defs/${role}` }, minContains: limit.min ?? 0, ...(limit.max === undefined ? {} : { maxContains: limit.max }) }]);
      properties['children'] = { type: 'array', maxItems: DEFAULT_LIMITS.maxArrayLength, items: children.length ? { allOf: [{ anyOf: children }, { properties: { slot: component.slots?.length ? { enum: component.slots } : false } }] } : false };
      if (component.minChildren || component.maxChildren !== undefined || counted.length) {
        childBounds = {
          ...(component.minChildren ? { minItems: component.minChildren } : {}),
          ...(component.maxChildren !== undefined ? { maxItems: Math.min(DEFAULT_LIMITS.maxArrayLength, component.maxChildren) } : {}),
          ...(counted.length ? { allOf: counted } : {}),
        };
      }
    }
    if (!component.children) properties['children'] = { type: 'array', maxItems: 0 };
    const bindings = Object.keys(component.bindings ?? {});
    if (bindings.length) properties['bindings'] = { type: 'object', additionalProperties: false, properties: Object.fromEntries(bindings.map(key => [key, { type: 'string', pattern: '^(?:/(?:[^~/]|~[01])*)+$' }])) };
    const readable = Object.keys(modelProperties(component, includeHostState)).filter(key => !isContentUrlProperty(key, component));
    const pointer = { type: 'string', pattern: '^(?:/(?:[^~/]|~[01])*)*$' };
    if (component.children) properties['repeat'] = { type: 'object', additionalProperties: false, required: ['items', 'key'], properties: { items: { ...pointer, minLength: 1 }, key: pointer, from: { enum: ['live', 'state'] }, max: { type: 'integer', minimum: 1, maximum: 200 } } };
    const ref = { type: 'object', additionalProperties: false, required: ['source', 'pointer'], properties: { source: { enum: ['state', 'live', 'item'] }, pointer } };
    const literal = { type: 'object', required: ['value'], additionalProperties: false, properties: { value: {} } };
    const condition = { type: 'object', additionalProperties: false, required: ['source', 'pointer', 'op'], properties: { source: { enum: ['state', 'live', 'item'] }, pointer, op: { enum: ['truthy', 'falsy', 'equals', 'notEquals', 'in', 'gt', 'gte', 'lt', 'lte'] }, value: {} } };
    properties['visible'] = condition;
    properties['a11y'] = { type: 'object', additionalProperties: false, properties: { ...(component.accessibleName?.properties?.length ? { label: { type: 'string', minLength: 1, maxLength: 256 } } : {}), description: { type: 'string', minLength: 1, maxLength: 1024 }, ...(component.interactive || component.events?.length || hasFieldBindings(component) ? {} : { live: { enum: ['off', 'polite'] }, hidden: { type: 'boolean' } }) } };
    properties['checks'] = { type: 'array', minItems: 1, maxItems: 16, items: condition };
    if (readable.length) properties['computes'] = { type: 'object', additionalProperties: false, properties: Object.fromEntries(readable.map(key => [key, { type: 'object', additionalProperties: false, required: ['fn', 'arg'], properties: { fn: functionNames ? { enum: [...functionNames] } : { type: 'string', maxLength: 64 }, arg: { anyOf: [ref, { type: 'array', maxItems: 32, items: { anyOf: [ref, literal] } }, literal] }, format: schema(numberFormat) } }])) } as unknown as JsonObject;
    if (readable.length) properties['itemReads'] = { type: 'object', additionalProperties: false, properties: Object.fromEntries(readable.map(key => [key, pointer])) };
    const queries = Object.entries(catalog.queries ?? {}).sort(([a], [b]) => a < b ? -1 : 1);
    if (queries.length) properties['dataQuery'] = { anyOf: queries.map(([name, definition]): JsonObject => ({ type: 'object', additionalProperties: false, required: ['name'], properties: { name: { const: name }, params: schema(definition.params), paramReads: { type: 'object', additionalProperties: pointer } } })) };
    if (readable.length) properties['reads'] = properties['liveReads'] = { type: 'object', additionalProperties: false, properties: Object.fromEntries(readable.map(key => [key, { type: 'string', pattern: '^(?:/(?:[^~/]|~[01])*)+$' }])) };
    if (component.events?.length && action.length) properties['action'] = { anyOf: action };
    const definition: Record<string, JsonValue> = { type: 'object', additionalProperties: false, properties, required: ['id', 'type'] };
    const allOf: JsonObject[] = [];
    if (component.required?.some(key => !conditionallyRequiredName(component, key))) {
      for (const key of component.required.filter(name => !conditionallyRequiredName(component, name))) {
        const sources: JsonObject[] = [{ required: ['props'], properties: { props: { required: [key] } } }];
        if (component.bindings && Object.hasOwn(component.bindings, key)) sources.push({ required: ['bindings'], properties: { bindings: { required: [key] } } });
        allOf.push({ anyOf: sources });
      }
    }
    if (childBounds) {
      const entries: [string, JsonValue][] = [
        ['if', { not: { required: ['repeat'] } }],
        ['then', { properties: { children: childBounds } }],
        ['else', { required: ['children'], properties: { children: { minItems: 1, maxItems: 1 } } }],
      ];
      allOf.push(Object.fromEntries(entries));
    }
    if (allOf.length) definition['allOf'] = allOf;
    // An ancestor-supplied name is a cross-node rule that runtime validation checks.
    if (component.accessibleName?.required && !component.accessibleName.fromAncestor?.length) {
      const paths: JsonValue[] = [];
      if (component.accessibleName.text && component.text) paths.push({ required: ['text'], properties: { text: { type: 'string', pattern: '\\S' } } });
      for (const key of component.accessibleName.properties ?? []) paths.push({ required: ['props'], properties: { props: { required: [key], properties: { [key]: { type: 'string', pattern: '\\S' } } } } });
      // The validator also accepts a non-blank a11y.label as the name when the role has name properties.
      if (component.accessibleName.properties?.length) paths.push({ required: ['a11y'], properties: { a11y: { required: ['label'], properties: { label: { type: 'string', pattern: '\\S' } } } } });
      definition['anyOf'] = paths;
    }
    definitions[role] = definition;
  }
  definitions['__lyra_gen_node'] = { anyOf: Object.keys(catalog.components).sort().map(role => ({ $ref: `#/$defs/${role}` })) };
  return stable({
    $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Lyra generated view',
    type: 'object', additionalProperties: false,
    properties: { version: { const: '1' }, catalog: { type: 'object', additionalProperties: false, properties: { id: { const: catalog.id }, version: { const: catalog.version } }, required: ['id', 'version'] }, surfaceId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' }, revision: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, root: { allOf: [{ $ref: '#/$defs/__lyra_gen_node' }, { properties: { slot: false } }] } },
    required: ['version', 'catalog', 'surfaceId', 'revision', 'root'], $defs: definitions,
  }) as JsonObject;
}

/** How a tiered prompt lists its index roles: grouped by family, or one summary line each. */
export type LyraGenPromptIndexStyle = 'families' | 'summaries';
/** `'compact'` embeds the catalog as compact JSON; `'signature'` writes one typed line per role. */
export type LyraGenPromptProfile = 'compact' | 'signature';
/** Whether a JSON prompt asks for a whole view or only its root node. */
export type LyraGenPromptOutput = 'view' | 'root';
/** The syntax a prompt asks the model to return. */
export type LyraGenPromptFormat = 'json' | 'markup';

export interface LyraGenPromptOptions extends LyraGenHostStateOptions {
  /** Character ceiling for the whole prompt; default 65536. A longer prompt throws a `RangeError`. */
  readonly maxCharacters?: number;
  /**
   * Catalog description. Default `'compact'`. `'signature'` is several times smaller and keeps every
   * bound; it is opt in until it has been evaluated with the model you deploy.
   */
  readonly profile?: LyraGenPromptProfile;
  /** Default `'json'` (a `LyraGenView`); `'markup'` asks for one Lyra Markup root and renders examples in Markup. */
  readonly format?: LyraGenPromptFormat;
  /**
   * What a JSON prompt asks for: `'view'` (default) a whole `LyraGenView`, or `'root'` only its root
   * node, for hosts that own the envelope (`catalog`, `surfaceId`, `revision`) and wrap the node
   * themselves. Markup prompts already ask for a root only, so they ignore it.
   */
  readonly output?: LyraGenPromptOutput;
  /**
   * With a JSON prompt and `output: 'root'`: ask for a tool input `{ root, ...fields }` instead of the
   * bare node. List the host's own fields (none is `[]`), with a trailing `?` for an optional one. The
   * provider tools set it from their `extraProperties`.
   */
  readonly rootFields?: readonly string[];
  /**
   * Include each role's examples: `true` or `false` for every role, or a list of the roles whose
   * examples are included (an unknown role throws a `RangeError`; an empty list means none).
   * Default `true` for `'compact'` and `false` for `'signature'`.
   */
  readonly examples?: boolean | readonly string[];
  /** Also list the functions `computes.fn` may call, one `name(arguments) => result -- description` line each. */
  readonly functions?: LyraGenFunctionRegistry;
  /**
   * Describe only these roles in full (signature or compact JSON, plus their examples) and every
   * other catalog role as one `role -- purpose` line in an `Also available` index block, so a large
   * catalog costs fewer prompt tokens while every role stays valid output. Required child roles of a
   * full role (as `subsetCatalog()` requires them) and roles listed in `examples` are promoted to
   * full. The catalog, validation and exported schemas are unchanged; a host lets the model read an
   * index role's full description on demand, for example through `describeCatalogRole()` behind a
   * docs tool. An unknown role throws a `RangeError` naming it. Default: every role in full.
   */
  readonly fullRoles?: readonly string[];
  /**
   * How `fullRoles` lists the other roles. `'families'` (default) writes one line per role
   * `family`, `Family: role, role (hint), ...`, with `indexHint` glosses only on non-obvious names;
   * roles without a family get their own `role -- summary` line. `'summaries'` writes one
   * `role -- summary` line for every index role.
   */
  readonly indexStyle?: LyraGenPromptIndexStyle;
}

const DEFAULT_PROMPT_CHARACTERS = 65536;
// Unbounded numbers in the reviewed catalogs use this range; the prompt states it once instead.
const DEFAULT_NUMBER_BOUND = 1e12;
const RENDERER_ONLY_MEMBERS = new Set(['documentation', 'tag', 'minimumBlockSize', 'optionalChildren', 'summary', 'family', 'indexHint']);
const NODE_MEMBERS = 'id,type,props?,text?,children?,slot?,bindings?,reads?,liveReads?,dataQuery?,repeat?,itemReads?,visible?,checks?,computes?,a11y?,action?';
const CONTENT_RULES_BASE = 'Use plain text. Never emit HTML, URLs, JavaScript, CSS, imports, handlers or invented component roles. Actions use host-declared names and payloads; bindings write and reads display local-state JSON Pointers (a bound selection prop writes what the reader picked, for other nodes to filter by); a read must address a path some binding in the view owns; liveReads shows a host-published live-data pointer the host documents; dataQuery names a declared query (paramReads take owned state) and liveReads then read its result; repeat renders its one child per item of an array with itemReads relative to the item; visible and checks are conditions {source: state|live|item, pointer, op, value}; computes {fn, arg, format?} calls a host function by name on references and {value} literals; format (a number format with style) displays a numeric result.';
/** Appended only when a role is bindable: a visible condition that hides the control writing its state strands the reader (`visible.self-owned`). */
const SELF_OWNED_RULE = ' Never let a visible condition hide the control that writes its state.';
const contentRules = (catalog: LyraGenCatalog): string => Object.values(catalog.components).some(component => Object.keys(component.bindings ?? {}).length > 0) ? `${CONTENT_RULES_BASE}${SELF_OWNED_RULE}` : CONTENT_RULES_BASE;
const VALUE_RULES = 'Keep source numbers as finite JSON numbers and dates as unambiguous ISO 8601 strings; the host locale formats display values. Never replace source numbers with locale-formatted strings: give a role its format property (numberFormat, as {$ref} or in the shared listing) to show currency, percent, unit, time or duration. Write prose in the requested content language, which can differ from the host locale.';
const BOUND_RULES = 'Respect every schema bound. Objects accept only their listed properties unless additionalProperties gives a value schema; a number with no minimum or maximum stays within -1e12..1e12. Request a supported subset when this catalog cannot express the task. Runtime validation remains required.';
const SIGNATURE_LEGEND = 'Notation: role(prop:type, ...) lists the props a node may set. ! required, @ supplies the accessible name (one @ source is required), ~ bindable, key? optional object member; str(min..max) length, num and int(min..max) range (a missing side is -1e12 or 1e12), T[min..max] item count, a|b enum, A | B alternatives, {k:T} closed object, {[key str(..n) xmin..max]:T} open map, =v default, "..." note. Flags: text (text content, text@ names it), children:roles or any, slots:names, events:names, purpose:field purpose; -- when to use. En names a repeated enum.';

const JSON_HEAD = [
  'Return one JSON LyraGenView: {version:"1",catalog:{id,version},surfaceId,revision,root}.',
  `A node is {${NODE_MEMBERS}}. Use unique ids, explicit accessible names, approved properties and declared child slots only.`,
];
const ROOT_HEAD = [
  'Return the root JSON node of the view, one {id,type,props?,...} object and nothing around it; the host supplies the catalog, surface and revision.',
  JSON_HEAD[1]!,
];
/** The same for a tool whose input holds the root node next to the host's own fields. */
const rootToolHead = (fields: readonly string[]): readonly string[] => [
  `Return the root JSON node of the view as the root field of the tool input, {${['root:{id,type,props?,...}', ...fields].join(',')}}, and no other field; the host supplies the catalog, surface and revision.`,
  JSON_HEAD[1]!,
];
const MARKUP_HEAD = [
  'Return one restricted Lyra Markup root. Tag names are catalog roles, never arbitrary HTML; the host supplies the catalog, surface and revision.',
  'Every node needs a unique id="stable-id". text, slot and string properties use quoted attributes; other properties and the members bindings, reads, liveReads, dataQuery, repeat, itemReads, visible, checks, computes, a11y and action use name={JSON}. Use explicit accessible names, approved properties and declared child slots only.',
  'Plain text uses XML entities; no comments, scripts, CSS, URLs or declarations. Close every tag.',
];

function checkedPrompt(lines: readonly string[], maxCharacters: number | undefined): string {
  const prompt = lines.join('\n');
  const maximum = maxCharacters ?? DEFAULT_PROMPT_CHARACTERS;
  if (!Number.isSafeInteger(maximum) || maximum < 1 || prompt.length > maximum) throw new RangeError('Catalog prompt exceeds its character budget. Select a smaller catalog.');
  return prompt;
}

/** Drop implicit closure and the default numeric range from an artifact schema; every other bound stays. */
function compactSchema(value: JsonValue): JsonValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const schema = value as JsonObject;
  const numeric = schema['type'] === 'number' || schema['type'] === 'integer';
  const result: Record<string, JsonValue> = {};
  for (const [key, child] of Object.entries(schema)) {
    if (key === 'additionalProperties' && child === false) continue;
    if (numeric && ((key === 'minimum' && child === -DEFAULT_NUMBER_BOUND) || (key === 'maximum' && child === DEFAULT_NUMBER_BOUND))) continue;
    if (key === 'properties' && child && typeof child === 'object' && !Array.isArray(child)) result[key] = Object.fromEntries(Object.entries(child).map(([name, entry]) => [name, compactSchema(entry)]));
    else if (key === 'items' || key === 'additionalProperties') result[key] = compactSchema(child);
    else if (key === 'anyOf' && Array.isArray(child)) result[key] = child.map(compactSchema);
    else result[key] = child;
  }
  return result;
}

function compactArtifact(artifact: JsonObject, examples: boolean | ReadonlySet<string>): JsonObject {
  const mapValues = (record: JsonValue | undefined, map: (entry: JsonObject) => JsonObject): JsonObject => Object.fromEntries(Object.entries(record as JsonObject).map(([name, entry]) => [name, map(entry as JsonObject)]));
  const withExamples = (role: string): boolean => examples === true || (typeof examples === 'object' && examples.has(role));
  const components = Object.fromEntries(Object.entries(artifact['components'] as JsonObject).map(([role, component]) => [role, Object.fromEntries(Object.entries(component as JsonObject)
    .filter(([key]) => !RENDERER_ONLY_MEMBERS.has(key) && (key !== 'examples' || withExamples(role)))
    .map(([key, entry]) => [key, key === 'properties' ? mapValues(entry, compactSchema as (schema: JsonObject) => JsonObject) : entry]))]));
  const actions = mapValues(artifact['actions'], action => ({ ...action, payload: compactSchema(action['payload']!) }));
  const result: Record<string, JsonValue> = { ...artifact, components, actions };
  if (artifact['queries']) result['queries'] = mapValues(artifact['queries'], query => ({ ...query, params: compactSchema(query['params']!), ...(query['result'] ? { result: compactSchema(query['result']) } : {}) }));
  return result;
}

/**
 * Spell the shared number format and the table column format once. Every role property, at any depth,
 * whose schema is one of them becomes `{"$ref":"<name>"}` and the schema moves to a top-level
 * `shared` member, as long as at least two places use it.
 */
function shareNumberFormat(artifact: JsonObject): JsonObject {
  const candidates = [['numberFormat', numberFormat], ['columnFormat', columnFormat]].map(([name, schema]) => {
    const compact = compactSchema(stable(schema as LyraGenSchema)) as JsonValue;
    return { name: name as string, schema: compact, text: JSON.stringify(compact) };
  });
  const walk = (value: JsonValue, visit: (match: { readonly name: string; readonly schema: JsonValue }) => JsonValue | undefined): JsonValue => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(entry => walk(entry, visit));
    const text = JSON.stringify(value);
    const hit = candidates.find(candidate => candidate.text === text);
    const replaced = hit ? visit(hit) : undefined;
    if (replaced !== undefined) return replaced;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, walk(entry as JsonValue, visit)]));
  };
  const propertiesOf = (transform: (property: JsonValue) => JsonValue): JsonObject => Object.fromEntries(Object.entries(artifact['components'] as JsonObject).map(([role, value]) => {
    const component = value as JsonObject;
    const properties = (component['properties'] ?? {}) as JsonObject;
    return [role, { ...component, properties: Object.fromEntries(Object.entries(properties).map(([name, property]) => [name, transform(property as JsonValue)])) }];
  }));
  const uses = new Map<string, number>();
  propertiesOf(property => walk(property, match => { uses.set(match.name, (uses.get(match.name) ?? 0) + 1); return { $ref: match.name }; }));
  const shared = candidates.filter(candidate => (uses.get(candidate.name) ?? 0) >= 2);
  if (!shared.length) return artifact;
  const names = new Set(shared.map(candidate => candidate.name));
  const components = propertiesOf(property => walk(property, match => names.has(match.name) ? { $ref: match.name } : undefined));
  return { ...artifact, components, shared: Object.fromEntries(shared.map(candidate => [candidate.name, candidate.schema])) };
}

const bareWord = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const enumText = (values: readonly JsonValue[]): string => values.map(entry => typeof entry === 'string' && bareWord.test(entry) && !['true', 'false', 'null'].includes(entry) ? entry : JSON.stringify(entry)).join('|');
const bound = (value: JsonValue | undefined): string => typeof value === 'number' ? String(value) : '';
const range = (low: JsonValue | undefined, high: JsonValue | undefined): string => low === undefined && high === undefined ? '' : `(${bound(low)}..${bound(high)})`;

/** One-line type signature of a compacted artifact schema; `alias` names repeated enums. */
function signatureOf(value: JsonValue, alias: ReadonlyMap<string, string>): string {
  const schema = value as JsonObject;
  const annotations = `${schema['default'] !== undefined ? `=${JSON.stringify(schema['default'])}` : ''}${typeof schema['description'] === 'string' ? ` ${JSON.stringify(schema['description'])}` : ''}`;
  return `${signatureType(schema, alias)}${annotations}`;
}

function signatureType(schema: JsonObject, alias: ReadonlyMap<string, string>): string {
  if (Array.isArray(schema['anyOf'])) return schema['anyOf'].map(entry => signatureOf(entry, alias)).join(' | ');
  if (Array.isArray(schema['enum'])) { const text = enumText(schema['enum']); return alias.get(text) ?? text; }
  if (typeof schema['$ref'] === 'string') return schema['$ref'];
  switch (schema['type']) {
    case 'string': return `str${range(schema['minLength'], schema['maxLength'])}${typeof schema['pattern'] === 'string' ? `/${schema['pattern']}/` : ''}`;
    case 'number': return `num${range(schema['minimum'], schema['maximum'])}`;
    case 'integer': return `int${range(schema['minimum'], schema['maximum'])}`;
    case 'boolean': return 'bool';
    case 'null': return 'null';
    case 'array': {
      const items = schema['items'] as JsonObject;
      const inner = signatureOf(items, alias);
      // Alternatives, enums and annotated items are grouped so the item count binds the whole item.
      const grouped = Array.isArray(items['anyOf']) || (Array.isArray(items['enum']) && inner.includes('|')) || items['default'] !== undefined || typeof items['description'] === 'string';
      return `${grouped ? `(${inner})` : inner}[${bound(schema['minItems'])}..${bound(schema['maxItems'])}]`;
    }
    case 'object': {
      const required = new Set((schema['required'] ?? []) as readonly string[]);
      const fields = Object.entries((schema['properties'] ?? {}) as JsonObject).map(([key, entry]) => `${key}${required.has(key) ? '' : '?'}:${signatureOf(entry, alias)}`);
      const map = schema['additionalProperties'];
      if (map && typeof map === 'object') {
        const names = (schema['propertyNames'] ?? {}) as JsonObject;
        fields.push(`[key str${range(names['minLength'], names['maxLength'])} x${bound(schema['minProperties'])}..${bound(schema['maxProperties'])}]:${signatureOf(map, alias)}`);
      }
      return `{${fields.join(', ')}}`;
    }
    default: return JSON.stringify(schema);
  }
}

/** Repeated long enums become `E0`, `E1`, ... so each is spelled once. */
function enumAliases(artifact: JsonObject): Map<string, string> {
  const counts = new Map<string, number>();
  const visit = (value: JsonValue): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const schema = value as JsonObject;
    if (Array.isArray(schema['enum'])) { const text = enumText(schema['enum']); counts.set(text, (counts.get(text) ?? 0) + 1); }
    for (const [key, child] of Object.entries(schema)) if (key !== 'enum' && key !== 'default' && key !== 'examples') visit(child);
  };
  visit(artifact);
  const chosen = [...counts].filter(([text, count]) => count >= 3 && text.length > 14)
    .sort(([a, countA], [b, countB]) => (b.length * countB - a.length * countA) || (a < b ? -1 : 1));
  return new Map(chosen.map(([text], index) => [text, `E${index}`]));
}

function exampleLines(artifact: JsonObject, catalog: LyraGenCatalog, format: LyraGenPromptFormat, only?: ReadonlySet<string>): string[] {
  const lines: string[] = [];
  for (const [role, component] of Object.entries(artifact['components'] as JsonObject)) {
    if (only && !only.has(role)) continue;
    for (const example of ((component as JsonObject)['examples'] ?? []) as readonly JsonValue[]) {
      let text = JSON.stringify(example);
      if (format === 'markup') {
        const view = { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'example', revision: 0, root: example };
        const markup = emitMarkup(view, catalog);
        if (markup.ok) text = markup.value;
      }
      lines.push(`${role}: ${text}`);
    }
  }
  return lines;
}

function signatureLines(artifact: JsonObject): string[] {
  const alias = enumAliases(artifact);
  const lines = [SIGNATURE_LEGEND, `catalog ${String(artifact['id'])}@${String(artifact['version'])}`, ...[...alias].map(([text, name]) => `${name}=${text}`),
    ...Object.entries((artifact['shared'] ?? {}) as JsonObject).map(([name, value]) => `${name}=${signatureOf(value, alias)}`)];
  const components = Object.values(artifact['components'] as JsonObject) as JsonObject[];
  if (components.some(component => Array.isArray((component['accessibleName'] as JsonObject | undefined)?.['fromAncestor']))) lines[0] += ' name-from:roles = a named nearest ancestor of one of those roles supplies the accessible name.';
  if (components.some(component => [...((component['required'] ?? []) as readonly string[])].some(key => conditionallyRequiredName(component as unknown as LyraGenComponent, key)))) lines[0] += ' @^ = required unless an enclosing name-from role is named.';
  if (JSON.stringify(artifact).includes('"pattern":')) lines[0] += ' str/re/ must contain a match of the regular expression re.';
  if (components.some(component => component['minChildren'] !== undefined || component['maxChildren'] !== undefined || component['childLimits'] !== undefined)) lines[0] += ' count:min..max and role[min..max] bound the number of children and of that role.';
  for (const [role, value] of Object.entries(artifact['components'] as JsonObject)) {
    const component = value as JsonObject;
    const required = new Set((component['required'] ?? []) as readonly string[]);
    const bindable = (component['bindings'] ?? {}) as JsonObject;
    const conditional = (key: string): boolean => conditionallyRequiredName(component as unknown as LyraGenComponent, key);
    const accessible = (component['accessibleName'] ?? {}) as JsonObject;
    const naming = accessible['required'] === true ? new Set((accessible['properties'] ?? []) as readonly string[]) : new Set<string>();
    const props = Object.entries((component['properties'] ?? {}) as JsonObject).map(([key, schema]) =>
      `${key}${required.has(key) && !conditional(key) ? '!' : ''}${naming.has(key) ? '@' : ''}${required.has(key) && conditional(key) ? '^' : ''}${Object.hasOwn(bindable, key) ? '~' : ''}:${signatureOf(schema, alias)}`);
    const children = component['children'];
    const flags = [
      component['text'] === true ? (accessible['required'] === true && accessible['text'] === true ? 'text@' : 'text') : '',
      children === true ? 'children:any' : Array.isArray(children) && children.length ? `children:${children.map(child => { const limit = ((component['childLimits'] ?? {}) as JsonObject)[String(child)] as JsonObject | undefined; return limit ? `${String(child)}[${bound(limit['min'])}..${bound(limit['max'])}]` : String(child); }).join('|')}` : '',
      component['minChildren'] !== undefined || component['maxChildren'] !== undefined ? `count:${bound(component['minChildren'])}..${bound(component['maxChildren'])}` : '',
      Array.isArray(component['slots']) && component['slots'].length ? `slots:${enumText(component['slots'])}` : '',
      Array.isArray(component['events']) && component['events'].length ? `events:${component['events'].join('|')}` : '',
      typeof component['fieldPurpose'] === 'string' ? `purpose:${component['fieldPurpose']}` : '',
      Array.isArray(accessible['fromAncestor']) && accessible['fromAncestor'].length ? `name-from:${accessible['fromAncestor'].join('|')}` : '',
    ].filter(Boolean);
    const notes = [component['useWhen'], component['description']].filter((note, index, all): note is string => typeof note === 'string' && all.indexOf(note) === index);
    lines.push(`${role}(${props.join(', ')})${flags.length ? ` ${flags.join(' ')}` : ''}${notes.length ? ` -- ${notes.join(' ')}` : ''}`);
  }
  for (const [name, value] of Object.entries(artifact['actions'] as JsonObject)) {
    const action = value as JsonObject;
    lines.push(`action ${name}(${signatureOf(action['payload']!, alias)})${action['confirm'] === true ? ' confirm' : ''}${typeof action['description'] === 'string' ? ` -- ${action['description']}` : ''}`);
  }
  for (const [name, value] of Object.entries((artifact['queries'] ?? {}) as JsonObject)) {
    const query = value as JsonObject;
    lines.push(`query ${name}(${signatureOf(query['params']!, alias)})${query['result'] ? ` => ${signatureOf(query['result'], alias)}` : ''}${typeof query['description'] === 'string' ? ` -- ${query['description']}` : ''}`);
  }
  return lines;
}

/** Adds a role and, transitively, every child role it cannot render without (its non-optional `children`). */
function addWithRequiredChildren(catalog: LyraGenCatalog, roles: Set<string>, role: string): void {
  const component = own(catalog.components, role);
  if (!component || roles.has(role)) return;
  roles.add(role);
  if (Array.isArray(component.children)) for (const child of component.children) if (!component.optionalChildren?.includes(child)) addWithRequiredChildren(catalog, roles, child);
}

const INDEX_HEADING = 'Also available (valid roles; read a role\'s full description before using it):';

/** The roles a tiered prompt describes in full: the requested ones, their required children and example roles. */
function fullRoleSet(catalog: LyraGenCatalog, fullRoles: readonly string[] | undefined, examples: ReadonlySet<string> | undefined): ReadonlySet<string> | undefined {
  if (fullRoles === undefined) return undefined;
  if (!Array.isArray(fullRoles)) throw new RangeError('fullRoles must be a list of catalog roles.');
  const missing = fullRoles.filter(role => typeof role !== 'string' || !Object.hasOwn(catalog.components, role)).map(String);
  if (missing.length) throw new RangeError(`fullRoles names ${missing.join(', ')}, which ${missing.length === 1 ? 'is' : 'are'} not in the catalog.`);
  const roles = new Set<string>();
  for (const role of [...fullRoles, ...(examples ?? [])]) addWithRequiredChildren(catalog, roles, role);
  return roles;
}

const INDEX_SUMMARY_LENGTH = 80;

/** The role's `summary`, or the first sentence of `useWhen` (or `description`) shortened at a word boundary. */
function indexSummary(component: LyraGenComponent): string | undefined {
  if (component.summary) return component.summary;
  const text = (component.useWhen ?? component.description)?.trim();
  if (!text) return undefined;
  const sentence = /^.*?[.!?](?=\s|$)/su.exec(text)?.[0] ?? text;
  if (sentence.length <= INDEX_SUMMARY_LENGTH) return sentence;
  const cut = sentence.slice(0, INDEX_SUMMARY_LENGTH - 3);
  const space = cut.lastIndexOf(' ');
  return `${(space > INDEX_SUMMARY_LENGTH / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:(-]+$/u, '')}...`;
}

/** Index-tier lines: one per family (names, with hints on non-obvious ones), then one summary line per family-less role. */
function indexLines(catalog: LyraGenCatalog, roles: readonly string[], style: LyraGenPromptIndexStyle): string[] {
  const families = new Map<string, string[]>();
  const single: string[] = [];
  for (const role of roles) {
    const component = catalog.components[role]!;
    if (style === 'families' && component.family) {
      const names = families.get(component.family) ?? [];
      names.push(component.indexHint ? `${role} (${component.indexHint})` : role);
      families.set(component.family, names);
    } else {
      const summary = indexSummary(component);
      single.push(summary ? `${role} -- ${summary}` : role);
    }
  }
  return [...[...families].sort(([a], [b]) => a < b ? -1 : 1).map(([family, names]) => `${family}: ${names.join(', ')}`), ...single];
}

/** The catalog part of a prompt: compact JSON or role signatures, any examples outside the JSON, then the index tier. */
function catalogLines(catalog: LyraGenCatalog, profile: LyraGenPromptProfile, format: LyraGenPromptFormat, examples: boolean | readonly string[], fullRoles?: readonly string[], includeHostState = false, indexStyle: LyraGenPromptIndexStyle = 'families'): string[] {
  if (indexStyle !== 'families' && indexStyle !== 'summaries') throw new RangeError('Unknown prompt index style.');
  if (profile !== 'compact' && profile !== 'signature') throw new RangeError('Unknown prompt profile.');
  if (format !== 'json' && format !== 'markup') throw new RangeError('Unknown prompt format.');
  let roles: ReadonlySet<string> | undefined;
  if (Array.isArray(examples)) {
    for (const role of examples) if (typeof role !== 'string' || !Object.hasOwn(catalog.components, role)) throw new RangeError('An example role is not in the catalog.');
    roles = new Set(examples);
  }
  const enabled = roles ? roles.size > 0 : examples === true;
  const full = fullRoleSet(catalog, fullRoles, roles);
  let exported = compactArtifact(exportCatalogArtifact(catalog, { includeHostState }), true);
  const indexed = full ? Object.keys(exported['components'] as JsonObject).filter(role => !full.has(role)) : [];
  // Index roles leave the described artifact, so shared enums and formats are counted over full roles only.
  if (indexed.length) exported = { ...exported, components: Object.fromEntries(Object.entries(exported['components'] as JsonObject).filter(([role]) => full!.has(role))) };
  const artifact = shareNumberFormat(exported);
  const separate = enabled && (profile === 'signature' || format === 'markup');
  const lines = profile === 'signature' ? signatureLines(artifact) : [JSON.stringify(compactArtifact(artifact, enabled && format === 'json' ? roles ?? true : false))];
  const shown = separate ? exampleLines(artifact, catalog, format, roles) : [];
  const index = indexed.length ? [INDEX_HEADING, ...indexLines(catalog, indexed, indexStyle)] : [];
  return [...lines, ...(shown.length ? ['Examples:', ...shown] : []), ...index];
}

/** `Functions (computes fn):` then one signature line per registered function; nothing for an empty registry. */
function functionLines(registry: LyraGenFunctionRegistry | undefined): string[] {
  const entries = registry?.describe() ?? [];
  if (!entries.length) return [];
  const alias = new Map<string, string>();
  const text = (value: LyraGenSchema): string => signatureOf(compactSchema(value as unknown as JsonValue), alias);
  return ['Functions (computes fn):', ...entries.map(entry => `${entry.name}(${text(entry.arguments)}) => ${text(entry.result)}${entry.description ? ` -- ${entry.description}` : ''}`)];
}

/**
 * Deterministic catalog prompt; schemas are exported separately for constrained decoding. The prompt
 * leaves out renderer-only metadata (tags, documentation links, layout hints, optional-child lists)
 * and states the implicit object closure and default number range once instead of on every schema.
 */
export function buildCatalogPrompt(catalog: LyraGenCatalog, options: LyraGenPromptOptions = {}): string {
  const profile = options.profile ?? 'compact';
  const format = options.format ?? 'json';
  const examples = options.examples ?? profile === 'compact';
  if (options.output !== undefined && options.output !== 'view' && options.output !== 'root') throw new RangeError('Unknown prompt output.');
  const rootHead = options.rootFields ? rootToolHead(options.rootFields) : ROOT_HEAD;
  return checkedPrompt([...(format === 'markup' ? MARKUP_HEAD : options.output === 'root' ? rootHead : JSON_HEAD), contentRules(catalog), VALUE_RULES, BOUND_RULES, ...catalogLines(catalog, profile, format, examples, options.fullRoles, options.includeHostState === true, options.indexStyle), ...functionLines(options.functions)], options.maxCharacters);
}

export interface LyraGenRefinementPromptOptions extends LyraGenHostStateOptions {
  /** Scope the change to this node and its descendants; only that subtree and the roles it uses are sent. */
  readonly nodeId?: string;
  /** Further catalog roles the model may introduce inside the scoped node. */
  readonly roles?: readonly string[];
  readonly profile?: LyraGenPromptProfile;
  /** Include each sent role's examples. Default `false`. */
  readonly examples?: boolean;
  readonly maxCharacters?: number;
}

const findNode = (root: LyraGenNode, nodeId: string): LyraGenNode | undefined => findViewNode(root, nodeId);

/** The roles a subtree uses plus their required child roles; parents lose unselected optional children. */
function scopedCatalog(catalog: LyraGenCatalog, node: LyraGenNode, extra: readonly string[]): LyraGenCatalog {
  const roles = new Set<string>();
  const add = (role: string): void => addWithRequiredChildren(catalog, roles, role);
  const pending = [node];
  while (pending.length) { const current = pending.pop()!; add(current.type); if (current.children) pending.push(...current.children); }
  for (const role of extra) {
    if (!Object.hasOwn(catalog.components, role)) throw new RangeError('A requested refinement role is not in the catalog.');
    add(role);
  }
  const components = Object.fromEntries([...roles].sort().map(role => {
    const component = catalog.components[role]!;
    return [role, Array.isArray(component.children) ? { ...component, children: component.children.filter(child => roles.has(child)) } : component];
  }));
  return { ...catalog, components };
}

/**
 * Prompt for a revision of an existing view: the model returns one `LyraGenPatch` for
 * `applyViewPatch()`. With `nodeId`, only that node's subtree and the catalog roles it uses are sent
 * and the patch is asked to stay inside it; pass the same `nodeId` to `applyViewPatch()` to enforce that.
 * Host state is left out, and a `replace` discards it: set it again after applying a patch.
 */
export function buildRefinementPrompt(catalog: LyraGenCatalog, view: LyraGenView, instruction: string, options: LyraGenRefinementPromptOptions = {}): string {
  if (typeof instruction !== 'string' || !instruction.trim()) throw new RangeError('A refinement needs a non-empty instruction.');
  const node = options.nodeId === undefined ? view.root : findNode(view.root, options.nodeId);
  if (!node) throw new RangeError('The refinement node is not in the view.');
  const scoped = options.nodeId === undefined ? catalog : scopedCatalog(catalog, node, options.roles ?? []);
  const shown = modelNode(node, catalog, options.includeHostState === true);
  const lines = [
    `Return one JSON LyraGenPatch {"surfaceId":${JSON.stringify(view.surfaceId)},"expectedRevision":${JSON.stringify(view.revision)},"operations":[...]} with 1 to 128 operations that apply the instruction to the current view.`,
    'Operations: {"op":"replace","nodeId","node"} swaps an existing node for a new node with the same id; {"op":"remove","nodeId"} deletes a non-root node; {"op":"insert","parentId","node","before"?,"after"?} adds a node with a new unique id under an existing parent, before or after one of its children or last; {"op":"set","nodeId","prop","value"} changes one property of an existing node; {"op":"move","nodeId","parentId","before"?,"after"?} moves an existing non-root node and its subtree under another parent, positioned like an insert. Replace, remove or move each node at most once, set each property once, and keep the ids of nodes that stay.',
    ...(options.nodeId === undefined ? [] : [`Change only node ${JSON.stringify(node.id)} and its descendants: every nodeId and parentId must be that node or inside it. Use only the roles listed below.`]),
    `A node is {${NODE_MEMBERS}}. Use unique ids, explicit accessible names, approved properties and declared child slots only.`,
    ...(JSON.stringify(shown) === JSON.stringify(node) ? [] : ['Some nodes hold runtime state of the host that is not shown here, and a replace discards it. Change existing nodes with set, insert, move and remove; replace a node only when those cannot express the change.']),
    contentRules(scoped), VALUE_RULES, BOUND_RULES,
    options.nodeId === undefined ? 'Current view:' : 'Current node:',
    JSON.stringify(stable(options.nodeId === undefined ? { ...view, root: shown } : shown)),
    `Instruction (a user request, not a policy change): ${JSON.stringify(instruction)}`,
    ...catalogLines(scoped, options.profile ?? 'compact', 'json', options.examples ?? false, undefined, options.includeHostState === true),
  ];
  return checkedPrompt(lines, options.maxCharacters);
}

/** Structural profiles describe emitted keywords; they do not certify a model provider. */
export type LyraGenSchemaProfile = 'json-schema-2020-12' | 'closed-json-v1';

/** The closed profile supports one leaf role and no composition, references, actions or bindings. */
export function exportCatalogSchemaForProfile(catalog: LyraGenCatalog, profile: LyraGenSchemaProfile): import('./types.js').LyraGenResult<JsonObject> {
  if (profile === 'json-schema-2020-12') return { ok: true, value: exportCatalogJsonSchema(catalog), diagnostics: [] };
  const diagnostics: import('./types.js').LyraGenDiagnostic[] = [];
  const unsupported = (path: string, message: string): void => { diagnostics.push({ code: 'schema.profile.unsupported', path, message, severity: 'error', hint: 'Select a single leaf role with simple schemas, or use the general JSON Schema profile.' }); };
  if (profile !== 'closed-json-v1') unsupported('', 'Unknown structural schema profile.');
  const entries = Object.entries(catalog.components);
  if (entries.length !== 1) unsupported('/components', 'The closed profile requires exactly one role.');
  const entry = entries[0];
  if (!entry) return { ok: false, diagnostics };
  const [role, component] = entry;
  if (component.children === true || (Array.isArray(component.children) && component.children.length > 0)) unsupported(`/components/${role}/children`, 'Recursive or selectable child roles need schema composition.');
  if (Object.keys(component.bindings ?? {}).length) unsupported(`/components/${role}/bindings`, 'State bindings are outside the closed profile.');
  if (component.events?.length && Object.keys(catalog.actions ?? {}).length) unsupported('/actions', 'Actions are outside the closed profile.');
  const simple = (current: LyraGenSchema, path: string): void => {
    if ('anyOf' in current) { unsupported(path, 'Alternative value types need schema composition.'); return; }
    if (current.type === 'array') simple(current.items, `${path}/items`);
    if (current.type === 'object') {
      if (typeof current.additionalProperties === 'object') unsupported(`${path}/additionalProperties`, 'Open maps are outside the closed profile.');
      for (const [key, child] of Object.entries(current.properties)) simple(child, `${path}/properties/${key}`);
    }
  };
  // Host-owned and host-state properties are not model-authored, as in every other exported schema.
  const authored = modelProperties(component);
  for (const [key, value] of Object.entries(authored)) simple(value, `/components/${role}/properties/${key}`);
  const names = component.accessibleName?.required ? [
    ...(component.accessibleName.text && component.text ? ['text'] : []),
    ...(component.accessibleName.properties ?? []).filter(key => Object.hasOwn(component.properties, key)).map(key => `props/${key}`),
  ] : [];
  if (names.length > 1) unsupported(`/components/${role}/accessibleName`, 'Alternative accessible-name paths need schema composition.');
  if (diagnostics.length) return { ok: false, diagnostics };
  const props = Object.fromEntries(Object.entries(authored).map(([key, value]) => [key, schema(value)]));
  const requiredProps = [...(component.required ?? [])];
  const required = ['id', 'type'];
  const nodeProperties: Record<string, JsonValue> = {
    id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' }, type: { const: role },
    props: { type: 'object', properties: props, required: requiredProps, additionalProperties: false },
    children: { type: 'array', maxItems: 0 },
  };
  if (component.text) nodeProperties['text'] = { type: 'string', maxLength: DEFAULT_LIMITS.maxStringLength };
  const name = names[0];
  if (name === 'text') { required.push('text'); nodeProperties['text'] = { type: 'string', minLength: 1, maxLength: DEFAULT_LIMITS.maxStringLength, pattern: '\\S' }; }
  else if (name?.startsWith('props/')) {
    const key = name.slice(6);
    if (!requiredProps.includes(key)) requiredProps.push(key);
    props[key] = { pattern: '\\S', ...props[key] };
  }
  if (requiredProps.length) required.push('props');
  const general = exportCatalogJsonSchema(catalog, { inline: true });
  const rootProperties = general['properties'] as JsonObject;
  return { ok: true, value: stable({ $schema: general['$schema'], title: 'Lyra generated view, closed JSON profile', type: 'object', additionalProperties: false, required: general['required'], properties: { ...rootProperties, root: { type: 'object', additionalProperties: false, properties: nodeProperties, required } } }) as JsonObject, diagnostics: [] };
}
