import type { LyraGenSchema } from '../types.js';

export const string = (maxLength = 4096): LyraGenSchema => ({ type: 'string', maxLength });
export const label: LyraGenSchema = { type: 'string', minLength: 1, maxLength: 256 };
export const boolean: LyraGenSchema = { type: 'boolean' };
export const number: LyraGenSchema = { type: 'number', minimum: -1e12, maximum: 1e12 };
export const count = (maximum: number, minimum = 0): LyraGenSchema => ({ type: 'integer', minimum, maximum });
export const choice = (...values: string[]): LyraGenSchema => ({ type: 'string', enum: values });
export const array = (items: LyraGenSchema, maxItems: number): LyraGenSchema => ({ type: 'array', items, maxItems });
export const object = (properties: Readonly<Record<string, LyraGenSchema>>, required: readonly string[] = []): LyraGenSchema => ({ type: 'object', properties, required, additionalProperties: false });
export const scalar: LyraGenSchema = { anyOf: [/* @__PURE__ */ string(), number, boolean, { type: 'null' }] };
export const size = /* @__PURE__ */ choice('s', 'm', 'l');
export const variant = /* @__PURE__ */ choice('neutral', 'brand', 'success', 'warning', 'danger');
export const appearance = /* @__PURE__ */ choice('accent', 'filled', 'outlined', 'filled-outlined', 'plain');
export const frame = /* @__PURE__ */ choice('card', 'plain');
/** `lr-stat` trend inputs, shared by the `stat` role and the `kpi-row` items that expand into it. */
export const deltaPercent: LyraGenSchema = { ...number };
export const goodDirection: LyraGenSchema = /* @__PURE__ */ choice('up', 'down');
export const named = { required: true, properties: ['label', 'accessibleLabel'] } as const;
export const documentation = (tag: string): string => `https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/${tag}.md`;
