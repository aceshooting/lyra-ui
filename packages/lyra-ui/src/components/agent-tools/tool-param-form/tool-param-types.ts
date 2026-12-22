export type ToolParamStringFormat = 'email' | 'uri' | 'date' | 'date-time';
export interface ToolParamEnumOption { readonly const: string; readonly title: string; }
export interface ToolParamEnumItems {
  readonly type?: 'string';
  readonly enum?: readonly string[];
  readonly anyOf?: readonly ToolParamEnumOption[];
}

/** Supported JSON Schema property types rendered by `<lr-tool-param-form>`. */
export type ToolParamFormPropertyType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
export type ToolParamFormPrimitive = string | number | boolean;

/**
 * One `schema.properties` entry. Supports primitives, bounded string-enum choices, string
 * `pattern` validation, bounded nested `object` fieldsets (with declared `properties`), repeatable
 * `array` items, and local `#/$defs/...` / `#/definitions/...` `$ref` pointers.
 */
export interface ToolParamFormProperty {
  readonly type?: ToolParamFormPropertyType;
  /** Local JSON Pointer into the root schema's `$defs` or `definitions`. */
  readonly $ref?: string;
  /** A closed set of string choices, rendered as a `<lr-select>`. Only meaningful when `type` is `'string'`. */
  readonly enum?: readonly string[];
  /** Display labels corresponding to `enum` values. */
  readonly enumNames?: readonly string[];
  /** Titled single-select choices. Only string constants are supported. */
  readonly oneOf?: readonly ToolParamEnumOption[];
  /** Array items schema: either string-enum choices (`enum`/`anyOf`) rendered as a multi-select,
   *  or a repeatable item property schema rendered with add/remove rows. */
  readonly items?: ToolParamEnumItems | ToolParamFormProperty;
  /** Child property map for a nested `type: 'object'` fieldset. */
  readonly properties?: Readonly<Record<string, ToolParamFormProperty>>;
  /** Required child keys for a nested `type: 'object'` fieldset. */
  readonly required?: readonly string[];
  /** Minimum and maximum Unicode code-point length of a string. */
  readonly minLength?: number;
  readonly maxLength?: number;
  /** ECMA-262 regular expression pattern validated against string values. */
  readonly pattern?: string;
  /** Supported string format validation. */
  readonly format?: ToolParamStringFormat;
  /** Inclusive finite numeric bounds. */
  readonly minimum?: number;
  readonly maximum?: number;
  /** Minimum and maximum item count on array fields. */
  readonly minItems?: number;
  readonly maxItems?: number;
  /** Helper text rendered under the field. */
  readonly description?: string;
  /** Display label. Falls back to the property key itself when omitted. */
  readonly title?: string;
  /** Pre-filled value used whenever `value` doesn't already have this key. */
  readonly default?: unknown;
  /** Exact primitive value required when the property is present. For a `'string'` (non-enum) or
   * `'number'`/`'integer'` property, `const` also pre-fills the field (taking priority over
   * `default` when both are present) and renders its control `readonly` — visible, focusable and
   * still submitted, but not editable. The `'boolean'`/enum `<lr-select>` fields are unaffected:
   * `const` there remains pure post-touch validation. */
  readonly const?: ToolParamFormPrimitive;
  /** Native editing-assistance hints forwarded when this property renders a text input. */
  readonly autocomplete?: string;
  readonly spellcheck?: boolean;
  readonly autocapitalize?: string;
  readonly autoCorrect?: string;
  readonly inputMode?: string;
  readonly enterKeyHint?: string;
}

/**
 * The JSON Schema subset `<lr-tool-param-form>` renders: an object whose properties use primitives,
 * string enums, string patterns, bounded nested `object` fieldsets, repeatable `array` items, and
 * local `$ref` definitions under `$defs` or `definitions`.
 */
export interface FlatToolParamSchema {
  readonly type: 'object';
  /** Optional JSON Schema dialect identifier; the renderer still applies its documented subset. */
  readonly $schema?: string;
  readonly properties: Readonly<Record<string, ToolParamFormProperty>>;
  readonly required?: readonly string[];
  readonly $defs?: Readonly<Record<string, ToolParamFormProperty>>;
  readonly definitions?: Readonly<Record<string, ToolParamFormProperty>>;
}

export type ToolParamFormValue = Readonly<Record<string, unknown>>;
