import type { LyraGenCatalog, LyraGenComponent } from './types.js';
import { assertComponentContentPolicy, isContentUrlProperty, snapshotFieldPolicy } from './content-admission.js';
import { validateSchema } from './schema.js';
import { assertSchemaPatterns } from './schema-pattern.js';
import { markCreatedCatalog } from './catalog-trust.js';

const unsafeProperty = /^(?:on|innerHTML$|outerHTML$|srcdoc$|style$|className$|constructor$|prototype$|__proto__$)/i;

/**
 * Deep-freeze a trusted definition. An object that is already frozen is still descended into, so a
 * shallowly frozen shell cannot keep a mutable policy below it; the visited set ends cycles.
 */
export function freeze<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
  if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    Object.freeze(value);
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor && 'value' in descriptor) freeze(descriptor.value, seen);
    }
  }
  return value;
}

/** `definition` with only the `selected` of its child roles; limits on the others go with them. */
export function keepChildRoles(definition: LyraGenComponent, selected: readonly string[]): LyraGenComponent {
  const { childLimits, ...rest } = definition;
  const limits = Object.entries(childLimits ?? {}).filter(([child]) => selected.includes(child));
  return { ...rest, children: selected, optionalChildren: selected.filter(child => definition.optionalChildren?.includes(child)), ...(limits.length ? { childLimits: Object.fromEntries(limits) } : {}) };
}

/** Deep-freeze plain schema data, including parts below an already frozen object, so its admission is reusable. */
export function freezeSchema(value: unknown, seen: WeakSet<object> = new WeakSet()): void {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== Array.prototype && prototype !== null) return;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && 'value' in descriptor) freezeSchema(descriptor.value, seen);
  }
  Object.freeze(value);
}

/** Defaults and host-owned keys must name declared properties, satisfy their schemas and stay out of required and bindings. */
function admitDefaults(role: string, component: LyraGenComponent): void {
  if (component.defaults === undefined && component.hostOwned === undefined) return;
  const defaults = component.defaults ?? {};
  if (component.defaults !== undefined && (typeof defaults !== 'object' || defaults === null || Array.isArray(defaults))) throw new TypeError(`Invalid defaults for ${role}`);
  for (const [key, value] of Object.entries(defaults)) {
    const schema = Object.hasOwn(component.properties, key) ? component.properties[key] : undefined;
    if (!schema || !validateSchema(value, schema).ok || isContentUrlProperty(key, component)) throw new TypeError(`Invalid default ${role}.${key}`);
  }
  const owned = component.hostOwned ?? [];
  if (!Array.isArray(owned) || new Set(owned).size !== owned.length) throw new TypeError(`Invalid host-owned properties for ${role}`);
  for (const key of owned) if (typeof key !== 'string' || !Object.hasOwn(defaults, key) || component.required?.includes(key) || Object.hasOwn(component.bindings ?? {}, key)) throw new TypeError(`Host-owned property ${role}.${String(key)} needs a default and must not be required or bound`);
}

/** Host-state keys name distinct declared properties that are neither required, bound nor host-owned. */
function admitHostState(role: string, component: LyraGenComponent): void {
  const state = component.hostState;
  if (state === undefined) return;
  if (!Array.isArray(state) || state.length > 64 || new Set(state).size !== state.length) throw new TypeError(`Invalid host-state properties for ${role}`);
  for (const key of state) {
    if (typeof key !== 'string' || !Object.hasOwn(component.properties, key) || component.required?.includes(key) || Object.hasOwn(component.bindings ?? {}, key) || component.hostOwned?.includes(key)) throw new TypeError(`Host-state property ${role}.${String(key)} must be declared and not required, bound or host-owned`);
  }
}

/** Display data skips the URL key check of open maps, so it is never a sink, a bound value or a URL itself. */
function admitDisplayData(role: string, component: LyraGenComponent): void {
  const data = component.displayData;
  if (data === undefined) return;
  if (!Array.isArray(data) || data.length > 64 || new Set(data).size !== data.length) throw new TypeError(`Invalid display-data properties for ${role}`);
  for (const key of data) {
    if (typeof key !== 'string' || !Object.hasOwn(component.properties, key) || Object.hasOwn(component.bindings ?? {}, key) || isContentUrlProperty(key, component)) throw new TypeError(`Display-data property ${role}.${String(key)} must be declared and not bound or a URL`);
  }
}

/** Index metadata is plain single-line text within its length ceiling. */
function admitIndexText(role: string, component: LyraGenComponent): void {
  const text = (value: unknown, max: number): boolean => value === undefined || (typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\r\n]/u.test(value));
  if (!text(component.summary, 120) || !text(component.family, 32) || !text(component.indexHint, 48)) throw new TypeError(`Invalid index summary, family or hint for ${role}`);
}

/** Child-count bounds are non-negative safe integers with `min <= max`, need `children` and name allowed child roles. */
function admitChildBounds(role: string, component: LyraGenComponent): void {
  const { minChildren, maxChildren, childLimits } = component;
  if (minChildren === undefined && maxChildren === undefined && childLimits === undefined) return;
  const count = (value: unknown): boolean => value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  const reject = (): never => { throw new TypeError(`Invalid child bounds for ${role}`); };
  if (!component.children || !count(minChildren) || !count(maxChildren) || (minChildren ?? 0) > (maxChildren ?? Infinity)) reject();
  if (childLimits !== undefined) {
    if (typeof childLimits !== 'object' || childLimits === null || Array.isArray(childLimits)) reject();
    for (const [child, limit] of Object.entries(childLimits)) {
      if ((Array.isArray(component.children) && !component.children.includes(child)) || !limit || typeof limit !== 'object' || !count(limit.min) || !count(limit.max) || (limit.min ?? 0) > (limit.max ?? Infinity) || (limit.min === undefined && limit.max === undefined)) reject();
    }
  }
}

/** Element names replace schema names only one to one, and never reach a member the schema itself could not name. */
function admitElementProperties(role: string, component: LyraGenComponent): void {
  const names: unknown = component.elementProperties;
  if (names === undefined) return;
  const declared = (key: string): boolean => Object.hasOwn(component.properties, key) || component.hostProperties?.includes(key) === true;
  if (names === null || typeof names !== 'object' || Array.isArray(names)) throw new TypeError(`Invalid element properties for ${role}`);
  const targets = new Set<unknown>();
  for (const [key, target] of Object.entries(names)) {
    if (!declared(key) || typeof target !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]{0,127}$/.test(target) || unsafeProperty.test(target)
      || declared(target) || targets.has(target) || isContentUrlProperty(target, component)) throw new TypeError(`Invalid element property ${role}.${key}`);
    targets.add(target);
  }
}

/**
 * A host that spreads a packaged role and reserves one of its properties keeps that property to
 * itself: it leaves the generated schema, so a role that later gains the property does not break the
 * host's catalog. Required, bound and URL properties stay declared, and the overlap check rejects them.
 */
function reserveHostProperties(component: LyraGenComponent): LyraGenComponent {
  const { hostProperties, properties } = component;
  if (!Array.isArray(hostProperties) || !component.prepareProperties) return component;
  const boundTo = new Set(Object.entries(component.bindings ?? {}).flatMap(([key, binding]) => [key, binding.property]));
  const reserved = new Set((hostProperties as readonly unknown[]).filter((key): key is string => typeof key === 'string'
    && Object.hasOwn(properties, key) && !component.required?.includes(key) && !boundTo.has(key) && !isContentUrlProperty(key, component)));
  if (!reserved.size) return component;
  return { ...component, properties: Object.fromEntries(Object.entries(properties).filter(([key]) => !reserved.has(key))) };
}

/** Create a trusted host catalog. Generated content must never construct this definition. */
export function createCatalog(definition: LyraGenCatalog): LyraGenCatalog {
  if (!definition.id.trim() || !definition.version.trim()) throw new TypeError('Catalog id and version are required.');
  if (Object.keys(definition.components).length === 0) throw new TypeError('A catalog must contain at least one reviewed role.');
  const fieldPolicy = snapshotFieldPolicy(definition);
  const components: Record<string, LyraGenComponent> = Object.create(null) as Record<string, LyraGenComponent>;
  for (const [role, declared] of Object.entries(definition.components)) {
    const component = reserveHostProperties(declared);
    assertComponentContentPolicy(component);
    if (!/^[a-z][a-z0-9-]*$/.test(role)) throw new TypeError(`Invalid catalog role: ${role}`);
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(component.tag)) throw new TypeError(`Invalid trusted tag: ${component.tag}`);
    for (const key of Object.keys(component.properties)) {
      if (unsafeProperty.test(key)) throw new TypeError(`Unsafe catalog property: ${key}`);
    }
    if (component.accessibleName?.required && !(component.accessibleName.text && component.text) && !component.accessibleName.properties?.some(key => Object.hasOwn(component.properties, key))) throw new TypeError(`Missing accessible name source for ${role}`);
    for (const key of component.required ?? []) if (!Object.hasOwn(component.properties, key)) throw new TypeError(`Unknown required property ${role}.${key}`);
    if (component.hostProperties !== undefined) {
      const host = component.hostProperties;
      if (!Array.isArray(host) || host.length > 64 || new Set(host).size !== host.length || !component.prepareProperties) throw new TypeError(`Invalid host properties for ${role}`);
      for (const key of host) {
        if (typeof key !== 'string' || !/^[A-Za-z_$][\w$]{0,127}$/.test(key) || unsafeProperty.test(key)) throw new TypeError(`Unsafe host property: ${key}`);
        if (Object.hasOwn(component.properties, key) || Object.hasOwn(component.bindings ?? {}, key) || (isContentUrlProperty(key, component) && !(component.urlSinks && Object.hasOwn(component.urlSinks, key) && component.urlSinks[key]?.urls))) throw new TypeError(`Host property ${role}.${key} must not be a generated, bound or URL property`);
      }
    }
    admitElementProperties(role, component);
    admitDefaults(role, component);
    admitHostState(role, component);
    admitDisplayData(role, component);
    admitIndexText(role, component);
    admitChildBounds(role, component);
    const from = component.accessibleName?.fromAncestor;
    if (from !== undefined && (!component.accessibleName?.required || !Array.isArray(from) || from.length === 0 || from.length > 16 || from.some(name => typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name)))) throw new TypeError(`Invalid ancestor accessible name for ${role}`);
    if (component.seriesKey !== undefined) {
      const { property, keep, collection } = component.seriesKey;
      const propSchema = typeof property === 'string' && Object.hasOwn(component.properties, property) ? component.properties[property] as { type?: string } : undefined;
      const colSchema = typeof collection === 'string' && Object.hasOwn(component.properties, collection) ? component.properties[collection] as { type?: string } : undefined;
      if (typeof property !== 'string' || typeof collection !== 'string' || typeof keep !== 'boolean' || propSchema?.type !== 'boolean' || colSchema?.type !== 'array') throw new TypeError(`Invalid series key for ${role}`);
    }
    if (component.initialProperties !== undefined) {
      const initial = component.initialProperties;
      if (!Array.isArray(initial) || initial.length > 16 || new Set(initial).size !== initial.length) throw new TypeError(`Invalid initial properties for ${role}`);
      for (const key of initial) if (!Object.hasOwn(component.properties, key) && !component.hostProperties?.includes(key)) throw new TypeError(`Initial property ${role}.${String(key)} must be a generated or host property`);
    }
    for (const [key, binding] of Object.entries(component.bindings ?? {})) {
      if (!Object.hasOwn(component.properties, key) || !Object.hasOwn(component.properties, binding.property)) throw new TypeError(`Unknown binding property ${role}.${key}`);
      if ((binding.kind !== undefined && binding.kind !== 'value' && binding.kind !== 'selection') || (binding.fromEvent !== undefined && typeof binding.fromEvent !== 'function')) throw new TypeError(`Invalid binding ${role}.${key}`);
    }
    components[role] = component;
  }
  for (const [role, component] of Object.entries(components)) {
    if (Array.isArray(component.children)) for (const child of component.children) {
      if (!Object.hasOwn(components, child)) throw new TypeError(`Missing child role ${role}.${child}`);
    }
    for (const child of component.optionalChildren ?? []) if (!Array.isArray(component.children) || !component.children.includes(child)) throw new TypeError(`Optional child ${role}.${child} must also be listed in children`);
  }
  for (const [role, component] of Object.entries(components)) for (const [key, schema] of Object.entries(component.properties)) assertSchemaPatterns(schema, `${role}.${key}`);
  for (const [name, action] of Object.entries(definition.actions ?? {})) assertSchemaPatterns(action.payload, `action ${name}`);
  for (const [name, query] of Object.entries(definition.queries ?? {})) { assertSchemaPatterns(query.params, `query ${name}`); assertSchemaPatterns(query.result, `query ${name}`); }
  const schemas = new WeakSet<object>();
  for (const component of Object.values(components)) for (const schema of Object.values(component.properties)) freezeSchema(schema, schemas);
  for (const action of Object.values(definition.actions ?? {})) freezeSchema(action.payload, schemas);
  for (const query of Object.values(definition.queries ?? {})) { freezeSchema(query.params, schemas); freezeSchema(query.result, schemas); }
  return markCreatedCatalog(freeze({ ...definition, components, ...(fieldPolicy ? { fieldPolicy } : {}) }));
}
