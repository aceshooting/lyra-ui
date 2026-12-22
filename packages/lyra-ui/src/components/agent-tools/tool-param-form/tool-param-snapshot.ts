import { isPlainDataRecord as isPlainRecord } from '../../../internal/data-descriptors.js';
import { snapshotStructuredData } from '../../../internal/structured-snapshot.js';
import {
  EMPTY_SCHEMA,
  MAX_ENUM_OPTIONS,
  MAX_SCHEMA_FIELDS,
  snapshotFormValue,
} from '../../../internal/tool-param-schema.js';
import type { FlatToolParamSchema, ToolParamFormProperty } from './tool-param-types.js';

export { EMPTY_SCHEMA, MAX_ENUM_OPTIONS, MAX_SCHEMA_FIELDS, snapshotFormValue };

/** Maximum nesting depth for recursive object/array schemas and local `$ref` chains. */
export const MAX_SCHEMA_DEPTH = 6;
/** Maximum cumulative property definitions admitted across one recursive schema. */
export const MAX_SCHEMA_TOTAL_FIELDS = 200;

export interface SchemaSnapshot {
  readonly schema: FlatToolParamSchema;
  readonly shapeError: 'object' | 'properties' | '';
  readonly exceededLimits: boolean;
}

interface SchemaWalkBudget {
  remainingFields: number;
  exceededLimits: boolean;
}

function snapshotSchemaStringArray(value: unknown): {
  readonly value?: readonly string[];
  readonly isArray: boolean;
  readonly malformed: boolean;
  readonly exceededLimit: boolean;
} {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { isArray: false, malformed: true, exceededLimit: false };
  }
  if (!isArray) return { isArray: false, malformed: true, exceededLimit: false };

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
    } else return { isArray: true, value: Object.freeze([]), malformed: true, exceededLimit: false };
  } catch {
    return { isArray: true, value: Object.freeze([]), malformed: true, exceededLimit: false };
  }

  const output: string[] = [];
  let malformed = false;
  for (let index = 0; index < Math.min(sourceLength, MAX_SCHEMA_FIELDS); index += 1) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      malformed = true;
      continue;
    }
    if (descriptor && 'value' in descriptor && typeof descriptor.value === 'string') {
      output.push(descriptor.value);
    } else malformed = true;
  }
  return {
    isArray: true,
    malformed,
    value: Object.freeze(output),
    exceededLimit: sourceLength > MAX_SCHEMA_FIELDS,
  };
}

interface SchemaEnumSnapshot {
  readonly value?: readonly string[];
  readonly malformed: boolean;
  readonly exceededLimit: boolean;
}

function snapshotSchemaEnum(value: unknown): SchemaEnumSnapshot {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { malformed: true, exceededLimit: false };
  }
  if (!isArray) return { malformed: true, exceededLimit: false };

  let sourceLength = 0;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, 'length');
    if (
      !descriptor
      || !('value' in descriptor)
      || typeof descriptor.value !== 'number'
      || !Number.isSafeInteger(descriptor.value)
      || descriptor.value < 0
    ) {
      return { malformed: true, exceededLimit: false };
    }
    sourceLength = descriptor.value;
  } catch {
    return { malformed: true, exceededLimit: false };
  }

  const output: string[] = [];
  for (let index = 0; index < Math.min(sourceLength, MAX_ENUM_OPTIONS); index += 1) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      return { malformed: true, exceededLimit: sourceLength > MAX_ENUM_OPTIONS };
    }
    if (!descriptor) continue;
    if (!('value' in descriptor) || typeof descriptor.value !== 'string') {
      return { malformed: true, exceededLimit: sourceLength > MAX_ENUM_OPTIONS };
    }
    output.push(descriptor.value);
  }
  return {
    value: Object.freeze(output),
    malformed: false,
    exceededLimit: sourceLength > MAX_ENUM_OPTIONS,
  };
}

interface BoundedSchemaValueSnapshot {
  readonly value?: unknown;
  readonly malformed: boolean;
  readonly exceededLimit: boolean;
}

function snapshotBoundedChoiceArray(value: unknown, depth: number): BoundedSchemaValueSnapshot {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { malformed: true, exceededLimit: false };
  }
  if (!isArray) {
    const fallback = snapshotStructuredData(value, { profile: 'form', structure: { depth } });
    if (fallback.invalid || fallback.truncated) return { malformed: true, exceededLimit: false };
    return { value: fallback.value, malformed: false, exceededLimit: false };
  }

  let sourceLength = 0;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, 'length');
    if (
      !descriptor
      || !Object.hasOwn(descriptor, 'value')
      || typeof descriptor.value !== 'number'
      || !Number.isSafeInteger(descriptor.value)
      || descriptor.value < 0
    ) {
      return { malformed: true, exceededLimit: false };
    }
    sourceLength = descriptor.value;
  } catch {
    return { malformed: true, exceededLimit: false };
  }

  const exceededLimit = sourceLength > MAX_ENUM_OPTIONS;
  const boundedLength = Math.min(sourceLength, MAX_ENUM_OPTIONS);
  const collected = new Array<unknown>(boundedLength);
  for (let index = 0; index < boundedLength; index += 1) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      return { malformed: true, exceededLimit };
    }
    if (!descriptor) continue;
    if (!Object.hasOwn(descriptor, 'value')) {
      return { malformed: true, exceededLimit };
    }
    collected[index] = descriptor.value;
  }
  const snapshot = snapshotStructuredData(collected, {
    profile: 'form',
    structure: { shape: 'array', depth },
  });
  if (snapshot.invalid || snapshot.truncated) return { malformed: true, exceededLimit };
  return {
    value: snapshot.value,
    malformed: false,
    exceededLimit,
  };
}

function snapshotChoiceSchemaItems(
  descriptors: PropertyDescriptorMap,
): BoundedSchemaValueSnapshot {
  const rest: Record<PropertyKey, unknown> = {};
  let enumDescriptor: PropertyDescriptor | undefined;
  let anyOfDescriptor: PropertyDescriptor | undefined;
  for (const key of Reflect.ownKeys(descriptors)) {
    const descriptor = descriptors[key as keyof PropertyDescriptorMap];
    if (!descriptor?.enumerable) continue;
    if (key === 'enum') {
      enumDescriptor = descriptor;
      continue;
    }
    if (key === 'anyOf') {
      anyOfDescriptor = descriptor;
      continue;
    }
    if (!Object.hasOwn(descriptor, 'value')) return { malformed: true, exceededLimit: false };
    Object.defineProperty(rest, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  const restSnapshot = snapshotStructuredData(rest, {
    profile: 'form',
    structure: { shape: 'record', depth: 1 },
  });
  if (restSnapshot.invalid || restSnapshot.truncated) {
    return { malformed: true, exceededLimit: false };
  }

  const output: Record<PropertyKey, unknown> = {};
  const baseRecord = (restSnapshot.value ?? Object.freeze({})) as Record<PropertyKey, unknown>;
  for (const key of Reflect.ownKeys(baseRecord)) {
    const descriptor = Object.getOwnPropertyDescriptor(baseRecord, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) continue;
    Object.defineProperty(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  let exceededLimit = false;
  for (const [key, descriptor] of [['enum', enumDescriptor], ['anyOf', anyOfDescriptor]] as const) {
    if (!descriptor) continue;
    if (!Object.hasOwn(descriptor, 'value')) return { malformed: true, exceededLimit };
    let entryValue: unknown;
    if (descriptor.value !== undefined) {
      const entrySnapshot = snapshotBoundedChoiceArray(descriptor.value, 2);
      if (entrySnapshot.exceededLimit) exceededLimit = true;
      if (entrySnapshot.malformed) return { malformed: true, exceededLimit };
      entryValue = entrySnapshot.value;
    }
    Object.defineProperty(output, key, {
      value: entryValue,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  return {
    value: Object.freeze(output),
    malformed: false,
    exceededLimit,
  };
}

function snapshotSchemaItems(
  value: unknown,
  depth: number,
  budget: SchemaWalkBudget,
): BoundedSchemaValueSnapshot {
  if (value === null || typeof value !== 'object') {
    const fallback = snapshotStructuredData(value, { profile: 'form', structure: { depth: 1 } });
    if (fallback.invalid || fallback.truncated) return { malformed: true, exceededLimit: false };
    return { value: fallback.value, malformed: false, exceededLimit: false };
  }
  let plain = false;
  try {
    plain = isPlainRecord(value);
  } catch {
    return { malformed: true, exceededLimit: false };
  }
  if (!plain) {
    const fallback = snapshotStructuredData(value, { profile: 'form', structure: { depth: 1 } });
    if (fallback.invalid || fallback.truncated) return { malformed: true, exceededLimit: false };
    return { value: fallback.value, malformed: false, exceededLimit: false };
  }

  let descriptors: PropertyDescriptorMap;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { malformed: true, exceededLimit: false };
  }

  const hasChoiceKey = Boolean(
    descriptors['enum']?.enumerable || descriptors['anyOf']?.enumerable,
  );
  if (hasChoiceKey) {
    return snapshotChoiceSchemaItems(descriptors);
  }
  if (depth >= MAX_SCHEMA_DEPTH) {
    budget.exceededLimits = true;
    return { value: Object.freeze({}), malformed: false, exceededLimit: true };
  }
  const nested = snapshotSchemaProperty(value, depth + 1, budget);
  return {
    value: nested.value,
    malformed: nested.malformed,
    exceededLimit: nested.exceededLimit,
  };
}

function snapshotPropertyMap(
  value: unknown,
  depth: number,
  budget: SchemaWalkBudget,
): {
  readonly map: Readonly<Record<string, ToolParamFormProperty>>;
  readonly malformed: boolean;
  readonly exceededLimit: boolean;
} {
  if (value === null || typeof value !== 'object' || !isPlainRecord(value)) {
    return { map: Object.freeze(Object.create(null)), malformed: true, exceededLimit: false };
  }
  let descriptors: PropertyDescriptorMap;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { map: Object.freeze(Object.create(null)), malformed: true, exceededLimit: false };
  }
  const output: Record<string, ToolParamFormProperty> = Object.create(null);
  let malformed = false;
  let exceededLimit = false;
  let localCount = 0;

  for (const key of Reflect.ownKeys(descriptors)) {
    const descriptor = descriptors[key as keyof PropertyDescriptorMap];
    if (typeof key !== 'string' || !descriptor?.enumerable) continue;
    localCount += 1;
    if (localCount > MAX_SCHEMA_FIELDS || budget.remainingFields <= 0) {
      exceededLimit = true;
      budget.exceededLimits = true;
      break;
    }
    budget.remainingFields -= 1;
    if (
      !('value' in descriptor)
      || descriptor.value === null
      || typeof descriptor.value !== 'object'
      || !isPlainRecord(descriptor.value)
    ) {
      malformed = true;
      continue;
    }
    if (depth > MAX_SCHEMA_DEPTH) {
      exceededLimit = true;
      budget.exceededLimits = true;
      continue;
    }
    const propertySnapshot = snapshotSchemaProperty(descriptor.value, depth, budget);
    if (propertySnapshot.malformed || !propertySnapshot.value) {
      malformed = true;
      if (propertySnapshot.exceededLimit) exceededLimit = true;
      continue;
    }
    if (propertySnapshot.exceededLimit) exceededLimit = true;
    output[key] = propertySnapshot.value;
  }

  return {
    map: Object.freeze(output),
    malformed,
    exceededLimit,
  };
}

function snapshotSchemaProperty(
  value: object,
  depth: number,
  budget: SchemaWalkBudget,
): {
  readonly value?: ToolParamFormProperty;
  readonly malformed: boolean;
  readonly exceededLimit: boolean;
} {
  let descriptors: PropertyDescriptorMap;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { malformed: true, exceededLimit: false };
  }

  const withoutBounded: Record<PropertyKey, unknown> = {};
  let enumDescriptor: PropertyDescriptor | undefined;
  let oneOfDescriptor: PropertyDescriptor | undefined;
  let enumNamesDescriptor: PropertyDescriptor | undefined;
  let itemsDescriptor: PropertyDescriptor | undefined;
  let propertiesDescriptor: PropertyDescriptor | undefined;
  let requiredDescriptor: PropertyDescriptor | undefined;

  for (const key of Reflect.ownKeys(descriptors)) {
    const descriptor = descriptors[key as keyof PropertyDescriptorMap];
    if (!descriptor?.enumerable) continue;
    if (key === 'enum') {
      enumDescriptor = descriptor;
      continue;
    }
    if (key === 'oneOf') {
      oneOfDescriptor = descriptor;
      continue;
    }
    if (key === 'enumNames') {
      enumNamesDescriptor = descriptor;
      continue;
    }
    if (key === 'items') {
      itemsDescriptor = descriptor;
      continue;
    }
    if (key === 'properties') {
      propertiesDescriptor = descriptor;
      continue;
    }
    if (key === 'required') {
      requiredDescriptor = descriptor;
      continue;
    }
    if (!Object.hasOwn(descriptor, 'value')) return { malformed: true, exceededLimit: false };
    Object.defineProperty(withoutBounded, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  const propertySnapshot = snapshotFormValue(withoutBounded);
  if (propertySnapshot.invalid || propertySnapshot.truncated) {
    return { malformed: true, exceededLimit: false };
  }

  const output: Record<PropertyKey, unknown> = {};
  for (const key of Reflect.ownKeys(propertySnapshot.value)) {
    const descriptor = Object.getOwnPropertyDescriptor(propertySnapshot.value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) continue;
    Object.defineProperty(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  let exceededLimit = false;
  if (enumDescriptor) {
    if (!Object.hasOwn(enumDescriptor, 'value')) return { malformed: true, exceededLimit: false };
    let choices: readonly string[] | undefined;
    if (enumDescriptor.value !== undefined) {
      const enumSnapshot = snapshotSchemaEnum(enumDescriptor.value);
      if (enumSnapshot.exceededLimit) exceededLimit = true;
      if (enumSnapshot.malformed) {
        return { malformed: true, exceededLimit };
      }
      choices = enumSnapshot.value;
    }
    Object.defineProperty(output, 'enum', {
      value: choices,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  for (const [key, descriptor] of [['oneOf', oneOfDescriptor], ['enumNames', enumNamesDescriptor]] as const) {
    if (!descriptor) continue;
    if (!Object.hasOwn(descriptor, 'value')) return { malformed: true, exceededLimit };
    let entryValue: unknown;
    if (descriptor.value !== undefined) {
      const entrySnapshot = snapshotBoundedChoiceArray(descriptor.value, 1);
      if (entrySnapshot.exceededLimit) exceededLimit = true;
      if (entrySnapshot.malformed) return { malformed: true, exceededLimit };
      entryValue = entrySnapshot.value;
    }
    Object.defineProperty(output, key, {
      value: entryValue,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  if (itemsDescriptor) {
    if (!Object.hasOwn(itemsDescriptor, 'value')) return { malformed: true, exceededLimit };
    let itemsValue: unknown;
    if (itemsDescriptor.value !== undefined) {
      const itemsSnapshot = snapshotSchemaItems(itemsDescriptor.value, depth, budget);
      if (itemsSnapshot.exceededLimit) exceededLimit = true;
      if (itemsSnapshot.malformed) return { malformed: true, exceededLimit };
      itemsValue = itemsSnapshot.value;
    }
    Object.defineProperty(output, 'items', {
      value: itemsValue,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  if (propertiesDescriptor) {
    if (!Object.hasOwn(propertiesDescriptor, 'value')) return { malformed: true, exceededLimit };
    if (propertiesDescriptor.value !== undefined) {
      if (depth >= MAX_SCHEMA_DEPTH) {
        exceededLimit = true;
        budget.exceededLimits = true;
        Object.defineProperty(output, 'properties', {
          value: Object.freeze(Object.create(null)),
          enumerable: true,
          configurable: false,
          writable: false,
        });
      } else {
        const nestedProps = snapshotPropertyMap(propertiesDescriptor.value, depth + 1, budget);
        if (nestedProps.exceededLimit) exceededLimit = true;
        if (nestedProps.malformed) return { malformed: true, exceededLimit };
        Object.defineProperty(output, 'properties', {
          value: nestedProps.map,
          enumerable: true,
          configurable: false,
          writable: false,
        });
      }
    }
  }

  if (requiredDescriptor) {
    if (!Object.hasOwn(requiredDescriptor, 'value')) return { malformed: true, exceededLimit };
    if (requiredDescriptor.value !== undefined) {
      const reqSnapshot = snapshotSchemaStringArray(requiredDescriptor.value);
      if (reqSnapshot.exceededLimit) exceededLimit = true;
      if (reqSnapshot.malformed) return { malformed: true, exceededLimit };
      Object.defineProperty(output, 'required', {
        value: reqSnapshot.value,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
  }

  return {
    value: Object.freeze(output) as unknown as ToolParamFormProperty,
    malformed: false,
    exceededLimit,
  };
}

export function snapshotSchema(value: unknown): SchemaSnapshot {
  if (value == null) return { schema: EMPTY_SCHEMA, shapeError: '', exceededLimits: false };
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    return { schema: EMPTY_SCHEMA, shapeError: 'object', exceededLimits: false };
  }
  if (typeof value !== 'object' || isArray) {
    return { schema: EMPTY_SCHEMA, shapeError: 'object', exceededLimits: false };
  }
  let rootDescriptors: PropertyDescriptorMap;
  try {
    rootDescriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { schema: EMPTY_SCHEMA, shapeError: 'object', exceededLimits: false };
  }
  const typeDescriptor = rootDescriptors['type'];
  if (!typeDescriptor || !('value' in typeDescriptor) || typeDescriptor.value !== 'object') {
    return { schema: EMPTY_SCHEMA, shapeError: 'object', exceededLimits: false };
  }
  const propertiesDescriptor = rootDescriptors['properties'];
  const propertiesValue = propertiesDescriptor && 'value' in propertiesDescriptor
    ? propertiesDescriptor.value
    : undefined;
  if (
    propertiesValue === null
    || typeof propertiesValue !== 'object'
    || !isPlainRecord(propertiesValue)
  ) {
    return { schema: EMPTY_SCHEMA, shapeError: 'properties', exceededLimits: false };
  }

  const budget: SchemaWalkBudget = {
    remainingFields: MAX_SCHEMA_TOTAL_FIELDS,
    exceededLimits: false,
  };
  let shapeError: SchemaSnapshot['shapeError'] = '';

  const rootProps = snapshotPropertyMap(propertiesValue, 1, budget);
  if (rootProps.malformed) shapeError = 'properties';
  let exceededLimits = rootProps.exceededLimit || budget.exceededLimits;

  const requiredDescriptor = rootDescriptors['required'];
  let required: readonly string[] | undefined;
  if (requiredDescriptor && 'value' in requiredDescriptor) {
    const requiredSnapshot = snapshotSchemaStringArray(requiredDescriptor.value);
    if (requiredSnapshot.malformed) shapeError = 'properties';
    if (requiredSnapshot.isArray) {
      required = requiredSnapshot.value;
      if (requiredSnapshot.exceededLimit) exceededLimits = true;
    } else if (requiredDescriptor.enumerable) {
      shapeError = 'properties';
    }
  } else if (requiredDescriptor?.enumerable) {
    shapeError = 'properties';
  }

  let defs: Readonly<Record<string, ToolParamFormProperty>> | undefined;
  let definitions: Readonly<Record<string, ToolParamFormProperty>> | undefined;
  for (const defsKey of ['$defs', 'definitions'] as const) {
    const desc = rootDescriptors[defsKey];
    if (!desc) continue;
    if (!('value' in desc)) {
      if (desc.enumerable) shapeError = 'properties';
      continue;
    }
    if (desc.value === undefined) continue;
    const defsSnapshot = snapshotPropertyMap(desc.value, 1, budget);
    if (defsSnapshot.malformed) shapeError = 'properties';
    if (defsSnapshot.exceededLimit || budget.exceededLimits) exceededLimits = true;
    if (defsKey === '$defs') defs = defsSnapshot.map;
    else definitions = defsSnapshot.map;
  }

  return {
    schema: Object.freeze({
      type: 'object',
      properties: rootProps.map,
      ...(required === undefined ? {} : { required }),
      ...(defs === undefined ? {} : { $defs: defs }),
      ...(definitions === undefined ? {} : { definitions }),
    }),
    shapeError,
    exceededLimits,
  };
}
