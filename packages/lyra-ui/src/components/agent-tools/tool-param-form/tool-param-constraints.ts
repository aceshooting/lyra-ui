import { isValidIsoDate } from '../../../internal/calendar-date.js';
import {
  MAX_ENUM_OPTIONS,
  TOOL_PARAM_STRING_FORMATS,
  hasValidToolParamChoiceShape,
  hasValidToolParamTypeScopedKeys,
} from '../../../internal/tool-param-schema.js';
import type { ToolParamEnumItems, ToolParamFormProperty, ToolParamStringFormat } from './tool-param-types.js';

export interface ToolParamChoice { readonly value: string; readonly label: string; }
export type ToolParamConstraintFailure =
  | 'minLength'
  | 'maxLength'
  | 'pattern'
  | 'minimum'
  | 'maximum'
  | 'format'
  | 'minItems'
  | 'maxItems'
  | 'selection';

const MAX_PATTERN_LENGTH = 512;
const MAX_COMPILED_PATTERNS = 256;
const MAX_CONSTRAINT_DEPTH = 8;

const SUPPORTED_REPEATABLE_ITEM_TYPES: ReadonlySet<string> = new Set([
  'string',
  'number',
  'integer',
  'boolean',
  'object',
  'array',
]);

/** Guards against catastrophic backtracking on untrusted tool schemas (nested quantifiers or backreferences). */
const NESTED_QUANTIFIER_RE = /\([^()]*[+*][^()]*\)[+*?{]|\\[1-9]/;

const choicesCache = new WeakMap<object, readonly ToolParamChoice[] | undefined>();
const constraintsCache = new WeakMap<object, boolean>();
const patternCache = new Map<string, RegExp | null>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** True when `property` is a nested `type: 'object'` schema with a declared `properties` record. */
export function isNestedObjectProperty(property: ToolParamFormProperty): boolean {
  return property.type === 'object' && isRecord(property.properties);
}

/** True when `property` is a bounded string-enum multi-select array (`items.enum` or `items.anyOf`). */
export function isChoiceArrayProperty(property: ToolParamFormProperty): boolean {
  if (property.type !== 'array' || !isRecord(property.items)) return false;
  return Object.hasOwn(property.items, 'enum') || Object.hasOwn(property.items, 'anyOf');
}

/** True when `property` is a repeatable array whose items render individual editable rows. */
export function isRepeatableArrayProperty(property: ToolParamFormProperty): boolean {
  if (property.type !== 'array' || !isRecord(property.items)) return false;
  return !isChoiceArrayProperty(property);
}

/** Compiles a bounded, safe ECMA-262 regular expression for string `pattern` validation, or returns `null`. */
function compileSafePattern(pattern: unknown): RegExp | null {
  if (typeof pattern !== 'string' || pattern.length > MAX_PATTERN_LENGTH) return null;
  if (patternCache.has(pattern)) return patternCache.get(pattern)!;
  let compiled: RegExp | null = null;
  if (!NESTED_QUANTIFIER_RE.test(pattern)) {
    try {
      compiled = new RegExp(pattern, 'u');
    } catch {
      compiled = null;
    }
  }
  if (patternCache.size >= MAX_COMPILED_PATTERNS) {
    const oldest = patternCache.keys().next().value;
    if (oldest !== undefined) patternCache.delete(oldest);
  }
  patternCache.set(pattern, compiled);
  return compiled;
}

/** Field snapshots have already removed accessors and detached nested values; the result is memoized per field. */
export function toolParamChoices(property: ToolParamFormProperty): readonly ToolParamChoice[] | undefined {
  if (choicesCache.has(property)) return choicesCache.get(property);
  const choices = computeChoices(property);
  choicesCache.set(property, choices);
  return choices;
}

function computeChoices(property: ToolParamFormProperty): readonly ToolParamChoice[] | undefined {
  const items = isChoiceArrayProperty(property) ? (property.items as ToolParamEnumItems) : undefined;
  const titled = property.type === 'array' ? items?.anyOf : property.oneOf;
  const values = property.type === 'array' ? items?.enum : property.enum;
  if (Array.isArray(titled)) {
    return Object.freeze(
      titled
        .slice(0, MAX_ENUM_OPTIONS)
        .filter((option) => option && typeof option.const === 'string' && typeof option.title === 'string')
        .map((option) => Object.freeze({ value: option.const, label: option.title })),
    );
  }
  if (Array.isArray(values)) {
    return Object.freeze(
      values.slice(0, MAX_ENUM_OPTIONS).map((value, index) =>
        Object.freeze({
          value,
          label: property.type === 'string' && Array.isArray(property.enumNames)
            ? (property.enumNames[index] ?? value)
            : value,
        }),
      ),
    );
  }
  return undefined;
}

/** Reject malformed constraints before looking at a field's value, including optional fields (memoized per field). */
export function validToolParamConstraints(property: ToolParamFormProperty): boolean {
  let valid = constraintsCache.get(property);
  if (valid === undefined) {
    valid = computeValidConstraints(property, 0);
    constraintsCache.set(property, valid);
  }
  return valid;
}

function computeValidConstraints(property: ToolParamFormProperty, depth: number): boolean {
  if (depth > MAX_CONSTRAINT_DEPTH) return false;
  const type = property.type;
  if (typeof type !== 'string') return false;

  for (const key of ['minLength', 'maxLength', 'minItems', 'maxItems'] as const) {
    const value = property[key];
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) return false;
  }
  for (const key of ['minimum', 'maximum'] as const) {
    const value = property[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) return false;
  }
  for (const [min, max] of [
    ['minLength', 'maxLength'],
    ['minimum', 'maximum'],
    ['minItems', 'maxItems'],
  ] as const) {
    if (property[min] !== undefined && property[max] !== undefined && property[min]! > property[max]!) {
      return false;
    }
  }
  if (property.format !== undefined && !TOOL_PARAM_STRING_FORMATS.has(property.format)) return false;
  if (property.pattern !== undefined) {
    if (type !== 'string' || compileSafePattern(property.pattern) === null) return false;
  }

  const record = property as unknown as Record<string, unknown>;
  if (type !== 'object' && (Object.hasOwn(record, 'properties') || Object.hasOwn(record, 'required'))) {
    return false;
  }
  if (!hasValidToolParamTypeScopedKeys(record, type)) return false;

  if (type === 'object') {
    if (!isRecord(property.properties)) return false;
    if (property.required !== undefined) {
      if (!Array.isArray(property.required) || property.required.some((entry) => typeof entry !== 'string')) {
        return false;
      }
    }
    return true;
  }

  if (type === 'array') {
    if (isChoiceArrayProperty(property)) {
      if (!hasValidToolParamChoiceShape(record, 'array')) return false;
      const choices = toolParamChoices(property);
      if (choices && new Set(choices.map((choice) => choice.value)).size !== choices.length) return false;
      return true;
    }
    if (!isRepeatableArrayProperty(property)) return false;
    const itemProp = property.items as ToolParamFormProperty;
    if (typeof itemProp.type !== 'string' || !SUPPORTED_REPEATABLE_ITEM_TYPES.has(itemProp.type)) {
      return false;
    }
    return computeValidConstraints(itemProp, depth + 1);
  }

  if (!hasValidToolParamChoiceShape(record, type)) return false;
  const choices = toolParamChoices(property);
  if (choices && new Set(choices.map((choice) => choice.value)).size !== choices.length) return false;
  return true;
}

function validFormat(value: string, format: ToolParamStringFormat): boolean {
  if (format === 'date') return isValidIsoDate(value);
  if (format === 'email') {
    const at = value.lastIndexOf('@');
    if (at <= 0 || at !== value.indexOf('@')) return false;
    const local = value.slice(0, at);
    const domain = value.slice(at + 1);
    if (!/^[a-z\d.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
    return domain.split('.').every(
      (label) => label.length > 0 && label.length <= 63 && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label),
    );
  }
  if (format === 'uri') {
    if (!/^[a-z][a-z\d+.-]*:/i.test(value) || /[\s\u0000-\u001f]/.test(value)) return false;
    try {
      new URL(value);
      return true;
    } catch {
      return false;
    }
  }
  const match = /^(\d{4}-\d{2}-\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?([Zz]|[+-](\d{2}):(\d{2}))$/.exec(value);
  return (
    !!match &&
    isValidIsoDate(match[1]!) &&
    Number(match[2]) <= 23 &&
    Number(match[3]) <= 59 &&
    Number(match[4]) <= 59 &&
    (match[6] === undefined || (Number(match[6]) <= 23 && Number(match[7]) <= 59))
  );
}

export function toolParamConstraintFailure(
  property: ToolParamFormProperty,
  value: unknown,
): ToolParamConstraintFailure | undefined {
  if (typeof value === 'string') {
    // JSON Schema length counts Unicode code points, unlike the native maxlength attribute.
    const length = Array.from(value).length;
    if (property.minLength !== undefined && length < property.minLength) return 'minLength';
    if (property.maxLength !== undefined && length > property.maxLength) return 'maxLength';
    if (property.format !== undefined && !validFormat(value, property.format)) return 'format';
    if (property.pattern !== undefined) {
      const regex = compileSafePattern(property.pattern);
      if (!regex || !regex.test(value)) return 'pattern';
    }
    const choices = toolParamChoices(property);
    if (choices && !choices.some((choice) => choice.value === value)) return 'selection';
  }
  if (typeof value === 'number') {
    if (property.minimum !== undefined && value < property.minimum) return 'minimum';
    if (property.maximum !== undefined && value > property.maximum) return 'maximum';
  }
  if (property.type === 'array') {
    if (!Array.isArray(value)) return 'selection';
    if (isChoiceArrayProperty(property)) {
      const choices = new Set(toolParamChoices(property)?.map((choice) => choice.value));
      if (
        value.some((entry) => typeof entry !== 'string' || !choices.has(entry)) ||
        new Set(value).size !== value.length
      ) {
        return 'selection';
      }
    }
    if (property.minItems !== undefined && value.length < property.minItems) return 'minItems';
    if (property.maxItems !== undefined && value.length > property.maxItems) return 'maxItems';
  }
  return undefined;
}
