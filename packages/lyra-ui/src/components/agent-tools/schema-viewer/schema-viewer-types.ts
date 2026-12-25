/** A JSON Schema. A sub-schema can also be `true`, which allows any value, or `false`, which allows none. */
export interface JsonSchemaNode {
  readonly $ref?: string;
  readonly $defs?: Readonly<Record<string, JsonSchemaNode | boolean>>;
  readonly definitions?: Readonly<Record<string, JsonSchemaNode | boolean>>;
  readonly type?: string | readonly string[];
  readonly title?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, JsonSchemaNode | boolean>>;
  readonly patternProperties?: Readonly<Record<string, JsonSchemaNode | boolean>>;
  readonly additionalProperties?: JsonSchemaNode | boolean;
  readonly items?: JsonSchemaNode | boolean | readonly (JsonSchemaNode | boolean)[];
  readonly required?: readonly string[];
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly default?: unknown;
  readonly examples?: readonly unknown[];
  readonly multipleOf?: number;
  readonly exclusiveMinimum?: number | boolean;
  readonly exclusiveMaximum?: number | boolean;
  readonly uniqueItems?: boolean;
  readonly deprecated?: boolean;
  readonly oneOf?: readonly (JsonSchemaNode | boolean)[];
  readonly anyOf?: readonly (JsonSchemaNode | boolean)[];
  readonly allOf?: readonly (JsonSchemaNode | boolean)[];
  readonly not?: JsonSchemaNode | boolean;
  readonly if?: JsonSchemaNode | boolean;
  readonly then?: JsonSchemaNode | boolean;
  readonly else?: JsonSchemaNode | boolean;
  readonly [key: string]: unknown;
}
