import { getPlainListFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';
import {
  isChoiceArrayProperty,
  isNestedObjectProperty,
  isRepeatableArrayProperty,
  toolParamChoices,
  toolParamConstraintFailure,
  validToolParamConstraints,
} from './tool-param-constraints.js';
import {
  MAX_SCHEMA_DEPTH,
  MAX_SCHEMA_TOTAL_FIELDS,
  snapshotFormValue,
} from './tool-param-snapshot.js';
import type {
  FlatToolParamSchema,
  ToolParamFormProperty,
  ToolParamFormValue,
} from './tool-param-types.js';

export type FieldPathSegment = string | number;
export type ToolParamValidationKey =
  | 'fieldMustBeBoolean'
  | 'fieldMustBeInteger'
  | 'fieldMustBeNumber'
  | 'fieldMustBeOneOf'
  | 'fieldMustBeString'
  | 'fieldMustEqual'
  | 'fieldRequired'
  | 'inputPatternMismatch'
  | 'schemaMustBeObject'
  | 'toolParamFormat'
  | 'toolParamInvalidConstraint'
  | 'toolParamInvalidSelection'
  | 'toolParamMaxItems'
  | 'toolParamMaxLength'
  | 'toolParamMaximum'
  | 'toolParamMinItems'
  | 'toolParamMinLength'
  | 'toolParamMinimum'
  | 'unsupportedFieldType'
  | 'valueInvalid';
type ToolParamLocalizeFn = (
  key: ToolParamValidationKey,
  fallback?: undefined,
  values?: Record<string, string | number>,
) => string;

const MAX_LISTED_CHOICES = 10;

export interface ResolvedToolParamSchema {
  readonly schema: FlatToolParamSchema;
  readonly refError: '' | 'invalid' | 'cycle';
  readonly exceededLimits: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Encodes a segment path into a deterministic field/error key. Top-level keys remain verbatim. */
export function encodeFieldPath(segments: readonly FieldPathSegment[]): string {
  let out = '';
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (typeof segment === 'number') {
      out += `[${segment}]`;
    } else if (index === 0) {
      out += segment;
    } else {
      out += `.${segment}`;
    }
  }
  return out;
}

const punctuatedSchemas = new WeakMap<FlatToolParamSchema, boolean>();

/** Whether a property name contains the punctuation that joins a path, so that two paths can read alike. */
function hasPunctuatedNames(schema: FlatToolParamSchema): boolean {
  let found = punctuatedSchemas.get(schema);
  if (found === undefined) {
    const visit = (
      properties: Readonly<Record<string, ToolParamFormProperty>>,
      required: readonly string[] | undefined,
    ): boolean =>
      [...Object.keys(properties), ...(required ?? [])].some((name) => /[.[]/.test(name))
      || Object.values(properties).some(visitProperty);
    const visitProperty = (prop: ToolParamFormProperty): boolean =>
      isNestedObjectProperty(prop)
        ? visit(prop.properties!, prop.required)
        : isRepeatableArrayProperty(prop) && visitProperty(prop.items as ToolParamFormProperty);
    found = visit(schema.properties, schema.required);
    punctuatedSchemas.set(schema, found);
  }
  return found;
}

/** Every path of the schema that {@link encodeFieldPath} writes as `key`. */
function pathsWrittenAs(schema: FlatToolParamSchema, key: string): FieldPathSegment[][] {
  const paths: FieldPathSegment[][] = [];
  const readNames = (
    properties: Readonly<Record<string, ToolParamFormProperty>>,
    required: readonly string[] | undefined,
    rest: string,
    path: FieldPathSegment[],
  ): void => {
    for (const name of new Set([...Object.keys(properties), ...(required ?? [])])) {
      if (!rest.startsWith(name)) continue;
      const prop = Object.hasOwn(properties, name) ? properties[name] : undefined;
      readRest(prop, rest.slice(name.length), [...path, name]);
    }
  };
  const readRest = (prop: ToolParamFormProperty | undefined, rest: string, path: FieldPathSegment[]): void => {
    if (rest === '') {
      paths.push(path);
    } else if (prop && isNestedObjectProperty(prop)) {
      if (rest.startsWith('.')) readNames(prop.properties!, prop.required, rest.slice(1), path);
    } else if (prop && isRepeatableArrayProperty(prop)) {
      const index = /^\[(0|[1-9]\d*)\]/.exec(rest);
      if (index) readRest(prop.items as ToolParamFormProperty, rest.slice(index[0].length), [...path, Number(index[1])]);
    }
  };
  readNames(schema.properties, schema.required, key, []);
  return paths;
}

/** The public key of a field: its encoded path. When punctuation in property names makes several
 * paths read alike, the one with the fewest segments keeps that key, and each other one is keyed by
 * the JSON text of its segments with enough leading hashes to avoid every ordinary path. */
export function fieldKey(schema: FlatToolParamSchema, segments: readonly FieldPathSegment[]): string {
  const key = encodeFieldPath(segments);
  if (segments.length === 1 || !hasPunctuatedNames(schema)) return key;
  const owner = pathsWrittenAs(schema, key)
    .reduce<FieldPathSegment[] | undefined>((best, path) => (best && best.length <= path.length ? best : path), undefined);
  const own = JSON.stringify(segments);
  if (!owner || JSON.stringify(owner) === own) return key;

  // JSON arrays start with '[', so distinct segment lists stay distinct after prefixing.
  // Each occupied candidate needs a different top-level name, bounded by the schema limits.
  let fallback = own;
  while (pathsWrittenAs(schema, fallback).length > 0) fallback = `#${fallback}`;
  return fallback;
}

function decodePointerToken(token: string): string {
  return token.replace(/~1/g, '/').replace(/~0/g, '~');
}

function lookupLocalRef(
  root: FlatToolParamSchema,
  pointer: string,
): ToolParamFormProperty | undefined {
  if (!pointer.startsWith('#/')) return undefined;
  const rawTokens = pointer.slice(2).split('/');
  if (rawTokens.length < 2) return undefined;
  const rootSection = decodePointerToken(rawTokens[0]!);
  if (rootSection !== '$defs' && rootSection !== 'definitions') return undefined;
  let current: unknown = rootSection === '$defs' ? root.$defs : root.definitions;
  for (let index = 1; index < rawTokens.length; index += 1) {
    if (!isPlainRecord(current)) return undefined;
    const key = decodePointerToken(rawTokens[index]!);
    if (!Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return isPlainRecord(current) ? (current as unknown as ToolParamFormProperty) : undefined;
}

interface RefResolveState {
  remainingNodes: number;
  refError: '' | 'invalid' | 'cycle';
  exceededLimits: boolean;
}

function mergeRefOverlay(
  target: ToolParamFormProperty,
  overlay: ToolParamFormProperty,
): ToolParamFormProperty {
  const merged: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(target)) {
    merged[key] = val;
  }
  for (const [key, val] of Object.entries(overlay)) {
    if (key === '$ref') continue;
    merged[key] = val;
  }
  return Object.freeze(merged) as unknown as ToolParamFormProperty;
}

function resolvePropertyNode(
  root: FlatToolParamSchema,
  prop: ToolParamFormProperty,
  depth: number,
  activeRefs: Set<string>,
  state: RefResolveState,
): ToolParamFormProperty {
  if (state.remainingNodes <= 0) {
    state.exceededLimits = true;
    return prop;
  }
  state.remainingNodes -= 1;

  let current = prop;
  let refHops = 0;
  const hopRefs: string[] = [];
  if (Object.hasOwn(current, '$ref') && typeof current.$ref !== 'string') {
    state.refError = state.refError || 'invalid';
    return Object.freeze({ type: undefined } as unknown as ToolParamFormProperty);
  }
  while (typeof current.$ref === 'string') {
    const pointer = current.$ref;
    if (activeRefs.has(pointer)) {
      state.refError = 'cycle';
      return Object.freeze({ type: undefined } as unknown as ToolParamFormProperty);
    }
    if (depth + refHops >= MAX_SCHEMA_DEPTH) {
      state.exceededLimits = true;
      return Object.freeze({ type: undefined } as unknown as ToolParamFormProperty);
    }
    const target = lookupLocalRef(root, pointer);
    if (!target) {
      state.refError = state.refError || 'invalid';
      return Object.freeze({ type: undefined } as unknown as ToolParamFormProperty);
    }
    activeRefs.add(pointer);
    hopRefs.push(pointer);
    refHops += 1;
    current = mergeRefOverlay(target, current);
    if (Object.hasOwn(current, '$ref') && typeof current.$ref !== 'string') {
      state.refError = state.refError || 'invalid';
      return Object.freeze({ type: undefined } as unknown as ToolParamFormProperty);
    }
  }

  try {
    if (current.type === 'object' && isPlainRecord(current.properties)) {
      if (depth >= MAX_SCHEMA_DEPTH) {
        state.exceededLimits = true;
        return Object.freeze({
          ...current,
          properties: Object.freeze(Object.create(null)),
        });
      }
      const resolvedProps: Record<string, ToolParamFormProperty> = Object.create(null);
      for (const [key, child] of Object.entries(current.properties)) {
        resolvedProps[key] = resolvePropertyNode(root, child, depth + 1, activeRefs, state);
      }
      return Object.freeze({
        ...current,
        properties: Object.freeze(resolvedProps),
      });
    }

    if (current.type === 'array' && isPlainRecord(current.items) && !isChoiceArrayProperty(current)) {
      if (depth >= MAX_SCHEMA_DEPTH) {
        state.exceededLimits = true;
        return current;
      }
      const resolvedItems = resolvePropertyNode(
        root,
        current.items as ToolParamFormProperty,
        depth + 1,
        activeRefs,
        state,
      );
      return Object.freeze({
        ...current,
        items: resolvedItems,
      });
    }

    return current;
  } finally {
    for (const ref of hopRefs) activeRefs.delete(ref);
  }
}

/** Resolves local `#/$defs/...` and `#/definitions/...` `$ref` pointers with cycle and depth bounds. */
export function resolveToolParamSchema(schema: FlatToolParamSchema): ResolvedToolParamSchema {
  const state: RefResolveState = {
    remainingNodes: MAX_SCHEMA_TOTAL_FIELDS * 2,
    refError: '',
    exceededLimits: false,
  };
  const resolvedProps: Record<string, ToolParamFormProperty> = Object.create(null);
  for (const [key, prop] of Object.entries(schema.properties)) {
    resolvedProps[key] = resolvePropertyNode(schema, prop, 1, new Set(), state);
  }
  return {
    schema: Object.freeze({
      ...schema,
      properties: Object.freeze(resolvedProps),
    }),
    refError: state.refError,
    exceededLimits: state.exceededLimits,
  };
}

/** Fallback value materialized when an object key is absent from caller-supplied `value`. */
export function schemaPropertyFallback(prop: ToolParamFormProperty): unknown {
  const supportsConstFallback =
    (prop.type === 'string' && !toolParamChoices(prop)?.length)
    || prop.type === 'number'
    || prop.type === 'integer';
  return supportsConstFallback && prop.const !== undefined ? prop.const : prop.default;
}

/** The snapshot boundary keeps this many entries of one value. */
const MAX_VALUE_ENTRIES = 50_000;

interface MaterializeBudget {
  remaining: number;
}

/** Charges entries before they are built, so repeated defaults cannot grow a value without end. */
function chargeEntries(budget: MaterializeBudget, entries: number): void {
  budget.remaining -= entries;
  if (budget.remaining < 0) throw new RangeError('The value and its defaults exceed the snapshot boundary.');
}

function materializeObjectValue(
  properties: Readonly<Record<string, ToolParamFormProperty>>,
  source: Record<string, unknown>,
  depth: number,
  budget: MaterializeBudget,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...source };
  chargeEntries(budget, Object.keys(out).length);
  if (depth > MAX_SCHEMA_DEPTH) return out;
  for (const [key, prop] of Object.entries(properties)) {
    const present = Object.hasOwn(source, key);
    const current = present ? source[key] : schemaPropertyFallback(prop);
    if (!present) {
      if (current === undefined) continue;
      chargeEntries(budget, 1);
    }
    Object.defineProperty(out, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: materializeNestedValue(prop, current, depth, budget),
    });
  }
  return out;
}

/** Fills the defaults inside an object, or inside each object row of an array. */
function materializeNestedValue(
  prop: ToolParamFormProperty,
  value: unknown,
  depth: number,
  budget: MaterializeBudget,
): unknown {
  if (isNestedObjectProperty(prop) && isPlainRecord(value)) {
    return materializeObjectValue(prop.properties!, value, depth + 1, budget);
  }
  if (!isRepeatableArrayProperty(prop) || !Array.isArray(value)) return value;
  const itemProp = prop.items as ToolParamFormProperty;
  if (!isNestedObjectProperty(itemProp)) return value;
  chargeEntries(budget, value.length);
  return value.map((entry) =>
    isPlainRecord(entry) ? materializeObjectValue(itemProp.properties!, entry, depth + 1, budget) : entry,
  );
}

/** `value` with every default filled in. Throws when the result does not fit the snapshot boundary,
 * because a shortened value would drop arguments the caller has set. */
export function resolveEffectiveSchemaValue(
  schema: FlatToolParamSchema,
  value: ToolParamFormValue,
): ToolParamFormValue {
  const materialized = materializeObjectValue(schema.properties, value, 0, { remaining: MAX_VALUE_ENTRIES });
  const snapshot = snapshotFormValue(materialized);
  if (snapshot.invalid || snapshot.truncated) {
    throw new RangeError('The value and its defaults exceed the snapshot boundary.');
  }
  return snapshot.value;
}

/** Builds a safe initial item value when the user adds a row to a repeatable array. */
function defaultRepeatableItemValue(
  itemProp: ToolParamFormProperty,
  depth = 0,
): unknown {
  const fallback = schemaPropertyFallback(itemProp);
  if (fallback !== undefined) return fallback;
  if (depth >= MAX_SCHEMA_DEPTH) return '';
  switch (itemProp.type) {
    case 'string': {
      const choices = toolParamChoices(itemProp);
      return choices && choices.length > 0 ? choices[0]!.value : '';
    }
    case 'number':
      return itemProp.minimum !== undefined && Number.isFinite(itemProp.minimum) ? itemProp.minimum : 0;
    case 'integer':
      return itemProp.minimum !== undefined && Number.isFinite(itemProp.minimum)
        ? Math.ceil(itemProp.minimum)
        : 0;
    case 'boolean':
      return false;
    case 'object':
      return isNestedObjectProperty(itemProp)
        ? materializeObjectValue(itemProp.properties!, {}, depth + 1, { remaining: MAX_VALUE_ENTRIES })
        : {};
    case 'array':
      return [];
    default:
      return '';
  }
}

export function readValueAtSegments(root: unknown, segments: readonly FieldPathSegment[]): {
  readonly present: boolean;
  readonly value: unknown;
} {
  let current: unknown = root;
  for (const segment of segments) {
    if (typeof segment === 'number') {
      if (!Array.isArray(current) || segment < 0 || segment >= current.length) {
        return { present: false, value: undefined };
      }
      current = current[segment];
    } else {
      if (!isPlainRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
        return { present: false, value: undefined };
      }
      current = current[segment];
    }
  }
  return { present: true, value: current };
}

export function readPropertyAtSegments(
  schema: FlatToolParamSchema,
  segments: readonly FieldPathSegment[],
): ToolParamFormProperty | undefined {
  if (segments.length === 0 || typeof segments[0] !== 'string') return undefined;
  let current: ToolParamFormProperty | undefined = Object.hasOwn(schema.properties, segments[0])
    ? schema.properties[segments[0]]
    : undefined;
  for (let index = 1; index < segments.length && current; index += 1) {
    const segment = segments[index]!;
    if (typeof segment === 'number') {
      current = isRepeatableArrayProperty(current)
        ? (current.items as ToolParamFormProperty)
        : undefined;
    } else {
      current = isNestedObjectProperty(current) && Object.hasOwn(current.properties!, segment)
        ? current.properties![segment]
        : undefined;
    }
  }
  return current;
}

function setRecursive(
  current: unknown,
  effective: unknown,
  segments: readonly FieldPathSegment[],
  index: number,
  nextVal: unknown,
): unknown {
  const segment = segments[index]!;
  const isLast = index === segments.length - 1;
  if (typeof segment === 'number') {
    const base = Array.isArray(current)
      ? [...current]
      : Array.isArray(effective)
        ? [...effective]
        : [];
    const childEffective = Array.isArray(effective) ? effective[segment] : undefined;
    base[segment] = isLast
      ? nextVal
      : setRecursive(base[segment], childEffective, segments, index + 1, nextVal);
    return base;
  }
  const base: Record<string, unknown> = isPlainRecord(current)
    ? { ...current }
    : isPlainRecord(effective)
      ? { ...effective }
      : {};
  const childEffective = isPlainRecord(effective) ? effective[segment] : undefined;
  const assigned = isLast
    ? nextVal
    : setRecursive(base[segment], childEffective, segments, index + 1, nextVal);
  Object.defineProperty(base, segment, {
    configurable: true,
    enumerable: true,
    writable: true,
    value: assigned,
  });
  return base;
}

export function setValueAtSegments(
  rootValue: ToolParamFormValue,
  effectiveRoot: ToolParamFormValue,
  segments: readonly FieldPathSegment[],
  nextVal: unknown,
): ToolParamFormValue {
  return setRecursive(rootValue, effectiveRoot, segments, 0, nextVal) as ToolParamFormValue;
}

export function deleteValueAtSegments(
  rootValue: ToolParamFormValue,
  effectiveRoot: ToolParamFormValue,
  segments: readonly FieldPathSegment[],
): ToolParamFormValue {
  if (segments.length === 1 && typeof segments[0] === 'string') {
    const next: Record<string, unknown> = { ...rootValue };
    Reflect.deleteProperty(next, segments[0]);
    return next;
  }
  const parentSegments = segments.slice(0, -1);
  const leaf = segments[segments.length - 1]!;
  if (typeof leaf !== 'string') return rootValue;
  const parentRead = readValueAtSegments(rootValue, parentSegments);
  const parentEffective = readValueAtSegments(effectiveRoot, parentSegments);
  const parentObj: Record<string, unknown> = isPlainRecord(parentRead.value)
    ? { ...parentRead.value }
    : isPlainRecord(parentEffective.value)
      ? { ...parentEffective.value }
      : {};
  Reflect.deleteProperty(parentObj, leaf);
  return setValueAtSegments(rootValue, effectiveRoot, parentSegments, parentObj);
}

export function appendRepeatableArrayItem(
  rootValue: ToolParamFormValue,
  effectiveRoot: ToolParamFormValue,
  segments: readonly FieldPathSegment[],
  itemProp: ToolParamFormProperty,
): ToolParamFormValue {
  const existing = readValueAtSegments(effectiveRoot, segments).value;
  const list = Array.isArray(existing) ? [...existing] : [];
  list.push(defaultRepeatableItemValue(itemProp));
  return setValueAtSegments(rootValue, effectiveRoot, segments, list);
}

export function removeRepeatableArrayItem(
  rootValue: ToolParamFormValue,
  effectiveRoot: ToolParamFormValue,
  segments: readonly FieldPathSegment[],
  removeIndex: number,
): ToolParamFormValue {
  const existing = readValueAtSegments(effectiveRoot, segments).value;
  if (!Array.isArray(existing) || removeIndex < 0 || removeIndex >= existing.length) return rootValue;
  const next = existing.filter((_, idx) => idx !== removeIndex);
  return setValueAtSegments(rootValue, effectiveRoot, segments, next);
}

export interface RecursiveValidationOptions {
  readonly schema: FlatToolParamSchema;
  readonly effective: ToolParamFormValue;
  readonly numberDrafts: ReadonlyMap<string, boolean>;
  readonly effectiveLocale: string;
}

function hasInvalidSchemaSubtree(prop: ToolParamFormProperty, depth: number): boolean {
  if (depth > MAX_SCHEMA_DEPTH) return false;
  const type = (prop as unknown as { type?: unknown })?.type;
  const supportedNestedObject = isNestedObjectProperty(prop);
  if (
    type !== 'string'
    && type !== 'number'
    && type !== 'integer'
    && type !== 'boolean'
    && type !== 'array'
    && !supportedNestedObject
  ) {
    return true;
  }
  if (!validToolParamConstraints(prop)) return true;
  if (supportedNestedObject) {
    return Object.values(prop.properties!).some((child) => hasInvalidSchemaSubtree(child, depth + 1));
  }
  if (isRepeatableArrayProperty(prop)) {
    return hasInvalidSchemaSubtree(prop.items as ToolParamFormProperty, depth + 1);
  }
  return false;
}

function selectionMessage(
  prop: ToolParamFormProperty,
  effectiveLocale: string,
  localize: ToolParamLocalizeFn,
): string {
  const choices = prop.type === 'string' ? toolParamChoices(prop) : undefined;
  if (!choices || choices.length === 0 || choices.length > MAX_LISTED_CHOICES) {
    return localize('toolParamInvalidSelection');
  }
  return localize('fieldMustBeOneOf', undefined, {
    values: getPlainListFormat(effectiveLocale, { style: 'long', type: 'disjunction' }).format(
      choices.map((choice) => choice.label),
    ),
  });
}

function constraintMessage(
  prop: ToolParamFormProperty,
  constraint: NonNullable<ReturnType<typeof toolParamConstraintFailure>>,
  effectiveLocale: string,
  localize: ToolParamLocalizeFn,
): string {
  const number = getPlainNumberFormat(effectiveLocale);
  switch (constraint) {
    case 'minLength':
      return localize('toolParamMinLength', undefined, { count: number.format(prop.minLength!), pluralCount: prop.minLength! });
    case 'maxLength':
      return localize('toolParamMaxLength', undefined, { count: number.format(prop.maxLength!), pluralCount: prop.maxLength! });
    case 'pattern':
      return localize('inputPatternMismatch');
    case 'minimum':
      return localize('toolParamMinimum', undefined, { value: number.format(prop.minimum!) });
    case 'maximum':
      return localize('toolParamMaximum', undefined, { value: number.format(prop.maximum!) });
    case 'minItems':
      return localize('toolParamMinItems', undefined, { count: number.format(prop.minItems!), pluralCount: prop.minItems! });
    case 'maxItems':
      return localize('toolParamMaxItems', undefined, { count: number.format(prop.maxItems!), pluralCount: prop.maxItems! });
    case 'format':
      return localize('toolParamFormat', undefined, { format: prop.format! });
    default:
      return selectionMessage(prop, effectiveLocale, localize);
  }
}

export function validateToolParamSchema(
  options: RecursiveValidationOptions,
  localize: (
    key: ToolParamValidationKey,
    fallback?: undefined,
    values?: Record<string, string | number>,
  ) => string,
): {
  errors: Record<string, string>;
  flags: ValidityStateFlags;
  /** Keys of required properties that the schema does not declare, so no field can show their error. */
  missing: string[];
} {
  const { schema, effective, numberDrafts, effectiveLocale } = options;
  const out: Record<string, string> = Object.create(null);
  const flags: ValidityStateFlags = {};
  const missing: string[] = [];

  const addError = (key: string, message: string): void => {
    Object.defineProperty(out, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: message,
    });
  };

  const validateAbsentSchemaOnly = (
    properties: Readonly<Record<string, ToolParamFormProperty>>,
    parentSegments: readonly FieldPathSegment[],
    depth: number,
  ): void => {
    if (depth > MAX_SCHEMA_DEPTH) return;
    for (const [key, prop] of Object.entries(properties)) {
      const segments = [...parentSegments, key];
      const pathKey = fieldKey(schema, segments);
      const type = (prop as unknown as { type?: unknown })?.type;
      const supportedNestedObject = isNestedObjectProperty(prop);
      if (
        type !== 'string'
        && type !== 'number'
        && type !== 'integer'
        && type !== 'boolean'
        && type !== 'array'
        && !supportedNestedObject
      ) {
        addError(pathKey, localize('unsupportedFieldType', undefined, { type: String(type) }));
        flags.customError = true;
        continue;
      }
      if (!validToolParamConstraints(prop)) {
        addError(pathKey, localize('toolParamInvalidConstraint'));
        flags.customError = true;
        continue;
      }
      if (supportedNestedObject) {
        validateAbsentSchemaOnly(prop.properties!, segments, depth + 1);
      } else if (isRepeatableArrayProperty(prop) && hasInvalidSchemaSubtree(prop.items as ToolParamFormProperty, depth + 1)) {
        addError(pathKey, localize('toolParamInvalidConstraint'));
        flags.customError = true;
      }
    }
  };

  const validateProperty = (
    prop: ToolParamFormProperty,
    segments: readonly FieldPathSegment[],
    present: boolean,
    value: unknown,
    isRequired: boolean,
    depth: number,
  ): void => {
    const pathKey = fieldKey(schema, segments);
    const type = (prop as unknown as { type?: unknown })?.type;
    const supportedNestedObject = isNestedObjectProperty(prop);

    if (
      type !== 'string'
      && type !== 'number'
      && type !== 'integer'
      && type !== 'boolean'
      && type !== 'array'
      && !supportedNestedObject
    ) {
      addError(pathKey, localize('unsupportedFieldType', undefined, { type: String(type) }));
      flags.customError = true;
      return;
    }

    if (!validToolParamConstraints(prop)) {
      addError(pathKey, localize('toolParamInvalidConstraint'));
      flags.customError = true;
      return;
    }

    if (isRepeatableArrayProperty(prop) && hasInvalidSchemaSubtree(prop.items as ToolParamFormProperty, depth + 1)) {
      addError(pathKey, localize('toolParamInvalidConstraint'));
      flags.customError = true;
      return;
    }

    if ((type === 'number' || type === 'integer') && numberDrafts.get(pathKey) === true) {
      addError(pathKey, localize(type === 'integer' ? 'fieldMustBeInteger' : 'fieldMustBeNumber'));
      flags.badInput = true;
      return;
    }

    if (!present) {
      if (isRequired) {
        addError(pathKey, localize('fieldRequired'));
        flags.valueMissing = true;
      } else if (supportedNestedObject && depth < MAX_SCHEMA_DEPTH) {
        validateAbsentSchemaOnly(prop.properties!, segments, depth + 1);
      }
      return;
    }

    if (supportedNestedObject) {
      if (!isPlainRecord(value)) {
        addError(pathKey, localize('schemaMustBeObject'));
        flags.typeMismatch = true;
        return;
      }
      if (depth >= MAX_SCHEMA_DEPTH) return;
      validateObjectRecord(
        prop.properties!,
        prop.required ?? [],
        value,
        segments,
        depth + 1,
      );
      return;
    }

    if (type === 'string' && typeof value !== 'string') {
      addError(pathKey, localize('fieldMustBeString'));
      flags.typeMismatch = true;
      return;
    }
    if (type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
      addError(pathKey, localize('fieldMustBeNumber'));
      flags.typeMismatch = true;
      return;
    }
    if (type === 'integer' && (typeof value !== 'number' || !Number.isFinite(value))) {
      addError(pathKey, localize('fieldMustBeInteger'));
      flags.typeMismatch = true;
      return;
    }
    if (type === 'integer' && !Number.isInteger(value)) {
      addError(pathKey, localize('fieldMustBeInteger'));
      flags.stepMismatch = true;
      return;
    }
    if (type === 'boolean' && typeof value !== 'boolean') {
      addError(pathKey, localize('fieldMustBeBoolean'));
      flags.typeMismatch = true;
      return;
    }

    if (type === 'array' && isRepeatableArrayProperty(prop)) {
      if (!Array.isArray(value)) {
        addError(pathKey, localize('valueInvalid'));
        flags.typeMismatch = true;
        return;
      }
      const constraint = toolParamConstraintFailure(prop, value);
      if (constraint) {
        addError(pathKey, constraintMessage(prop, constraint, effectiveLocale, localize));
        flags.customError = true;
      }
      if (depth < MAX_SCHEMA_DEPTH) {
        const itemProp = prop.items as ToolParamFormProperty;
        for (let index = 0; index < value.length; index += 1) {
          const itemValue = value[index];
          validateProperty(
            itemProp,
            [...segments, index],
            itemValue !== undefined,
            itemValue,
            true,
            depth + 1,
          );
        }
      }
      return;
    }

    const constraint = toolParamConstraintFailure(prop, value);
    if (constraint) {
      addError(pathKey, constraintMessage(prop, constraint, effectiveLocale, localize));
      flags.customError = true;
      return;
    }
    if (prop.const !== undefined && value !== prop.const) {
      addError(pathKey, localize('fieldMustEqual', undefined, { value: JSON.stringify(prop.const) }));
      flags.customError = true;
    }
  };

  const validateObjectRecord = (
    properties: Readonly<Record<string, ToolParamFormProperty>>,
    requiredList: readonly string[],
    record: Record<string, unknown>,
    parentSegments: readonly FieldPathSegment[],
    depth: number,
  ): void => {
    const required = new Set(requiredList);
    for (const [key, prop] of Object.entries(properties)) {
      const present = Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined;
      validateProperty(prop, [...parentSegments, key], present, record[key], required.has(key), depth);
    }
    for (const key of required) {
      if (Object.prototype.hasOwnProperty.call(properties, key)) continue;
      if (!Object.prototype.hasOwnProperty.call(record, key) || record[key] === undefined) {
        const pathKey = fieldKey(schema, [...parentSegments, key]);
        missing.push(pathKey);
        addError(pathKey, localize('fieldRequired'));
        flags.valueMissing = true;
      }
    }
  };

  validateObjectRecord(schema.properties, schema.required ?? [], effective, [], 0);
  return { errors: out, flags, missing };
}
