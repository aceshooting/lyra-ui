import { snapshotStructuredData } from './structured-snapshot.js';
import type {
  FlatToolParamSchema,
  ToolParamFormValue,
} from '../components/agent-tools/tool-param-form/tool-param-types.js';

export const MAX_SCHEMA_FIELDS = 100;
export const MAX_ENUM_OPTIONS = 500;

export const EMPTY_SCHEMA: FlatToolParamSchema = Object.freeze({
  type: 'object',
  properties: Object.freeze({}),
});

export const TOOL_PARAM_PROPERTY_TYPES: ReadonlySet<string> = new Set([
  'string',
  'number',
  'integer',
  'boolean',
  'array',
]);

export const TOOL_PARAM_STRING_FORMATS: ReadonlySet<string> = new Set([
  'email',
  'uri',
  'date',
  'date-time',
]);

const SCHEMA_KEYS: ReadonlySet<string> = new Set(['type', 'properties', 'required', '$schema']);
const PROPERTY_KEYS: ReadonlySet<string> = new Set([
  'type',
  'enum',
  'description',
  'title',
  'default',
  'const',
  'autocomplete',
  'spellcheck',
  'autocapitalize',
  'autoCorrect',
  'inputMode',
  'enterKeyHint',
  'minLength',
  'maxLength',
  'format',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'oneOf',
  'enumNames',
  'items',
]);
const STRING_ONLY_KEYS = ['minLength', 'maxLength', 'format', 'enum', 'oneOf', 'enumNames'] as const;
const NUMBER_ONLY_KEYS = ['minimum', 'maximum'] as const;
const ARRAY_ONLY_KEYS = ['minItems', 'maxItems', 'items'] as const;
const ITEMS_KEYS: ReadonlySet<string> = new Set(['type', 'enum', 'anyOf']);
const OPTION_KEYS: ReadonlySet<string> = new Set(['const', 'title']);

/** Values use the shared descriptor walker with the form's JSON-only, depth-16 profile. */
export function snapshotFormValue(value: unknown): {
  readonly value: ToolParamFormValue;
  readonly invalid: boolean;
  readonly truncated: boolean;
} {
  if (value == null) return { value: Object.freeze({}), invalid: false, truncated: false };
  const snapshot = snapshotStructuredData(value, {
    profile: 'form',
    structure: { shape: 'record', depth: 0 },
  });
  return { ...snapshot, value: (snapshot.value ?? Object.freeze({})) as ToolParamFormValue };
}

export function isToolParamRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isToolParamStringArray(
  value: unknown,
  maxLength: number = MAX_ENUM_OPTIONS,
): value is readonly string[] {
  if (!Array.isArray(value) || value.length > maxLength) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (typeof value[index] !== 'string') return false;
  }
  return true;
}

export function isValidToolParamTitledChoices(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ENUM_OPTIONS) return false;
  for (let index = 0; index < value.length; index += 1) {
    const option: unknown = value[index];
    if (
      !isToolParamRecord(option)
      || typeof option['const'] !== 'string'
      || typeof option['title'] !== 'string'
      || Object.keys(option).some((key) => !OPTION_KEYS.has(key))
    ) {
      return false;
    }
  }
  return true;
}

/** Rejects type-scoped schema keywords declared on an incompatible property `type`. */
export function hasValidToolParamTypeScopedKeys(
  property: Record<string, unknown>,
  type: string,
): boolean {
  if (type !== 'string' && STRING_ONLY_KEYS.some((key) => Object.hasOwn(property, key))) {
    return false;
  }
  if (type !== 'number' && type !== 'integer' && NUMBER_ONLY_KEYS.some((key) => Object.hasOwn(property, key))) {
    return false;
  }
  if (type !== 'array' && ARRAY_ONLY_KEYS.some((key) => Object.hasOwn(property, key))) {
    return false;
  }
  return true;
}

/** Validates `enum`, `enumNames`, `oneOf`, and array `items` choice definitions. */
export function hasValidToolParamChoiceShape(
  property: Record<string, unknown>,
  type: string,
): boolean {
  const choices = property['enum'];
  if (choices !== undefined && (!isToolParamStringArray(choices, MAX_ENUM_OPTIONS) || choices.length === 0)) {
    return false;
  }
  const oneOf = property['oneOf'];
  if (oneOf !== undefined && (choices !== undefined || !isValidToolParamTitledChoices(oneOf))) {
    return false;
  }
  const enumNames = property['enumNames'];
  if (
    enumNames !== undefined
    && (
      !isToolParamStringArray(enumNames, MAX_ENUM_OPTIONS)
      || !Array.isArray(choices)
      || enumNames.length !== choices.length
    )
  ) {
    return false;
  }
  if (type === 'array') {
    const items = property['items'];
    if (!isToolParamRecord(items)) return false;
    if (Object.keys(items).some((key) => !ITEMS_KEYS.has(key))) return false;
    const itemEnum = items['enum'];
    if (items['anyOf'] !== undefined) {
      if (
        itemEnum !== undefined
        || (items['type'] !== undefined && items['type'] !== 'string')
        || !isValidToolParamTitledChoices(items['anyOf'])
      ) {
        return false;
      }
    } else if (
      items['type'] !== 'string'
      || !isToolParamStringArray(itemEnum, MAX_ENUM_OPTIONS)
      || itemEnum.length === 0
    ) {
      return false;
    }
  }
  return true;
}

/** Validates a single flat-schema property entry, rejecting unsupported keywords. */
export function isSupportedToolParamProperty(field: unknown): boolean {
  if (!isToolParamRecord(field)) return false;
  if (Object.keys(field).some((key) => !PROPERTY_KEYS.has(key))) return false;
  const type = field['type'];
  if (typeof type !== 'string' || !TOOL_PARAM_PROPERTY_TYPES.has(type)) return false;
  return hasValidToolParamTypeScopedKeys(field, type) && hasValidToolParamChoiceShape(field, type);
}

/** Validates a complete snapshotted flat object schema against the supported subset. */
export function isSupportedFlatToolParamSchema(schema: unknown): boolean {
  if (!isToolParamRecord(schema)) return false;
  if (Object.keys(schema).some((key) => !SCHEMA_KEYS.has(key))) return false;
  if (schema['type'] !== 'object') return false;
  if (
    Object.hasOwn(schema, 'required')
    && !isToolParamStringArray(schema['required'], MAX_SCHEMA_FIELDS)
  ) {
    return false;
  }
  const properties = schema['properties'];
  if (!isToolParamRecord(properties)) return false;
  const entries = Object.values(properties);
  if (entries.length > MAX_SCHEMA_FIELDS) return false;
  return entries.every(isSupportedToolParamProperty);
}
