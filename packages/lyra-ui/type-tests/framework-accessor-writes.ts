import type { LyraReactIntrinsicElements } from '../src/custom-elements-jsx.js';
import type { LyraComponentTypeMap } from '../src/framework-types.js';
import type { LyraSvelteElements } from '../src/svelte.js';
import type { LyraVueGlobalComponents } from '../src/vue.js';

// Framework props accept what the setters accept. Reads keep the narrower type of the getter.
type Properties = { [Tag in keyof LyraComponentTypeMap]?: LyraComponentTypeMap[Tag]['properties'] };
type VueProperties = {
  [Tag in keyof LyraVueGlobalComponents]?: InstanceType<LyraVueGlobalComponents[Tag]>['$props'];
};

const writes = {
  'lr-table': { selectedRowKeys: new Set([1, 'b']), expandedRowKeys: new Set(['a']), autocorrect: null },
  'lr-json-schema-viewer': { schema: false },
  'lr-tool-approval-dialog': { autocorrect: null },
  'lr-tool-select-dialog': { autocorrect: 'off' },
  'lr-eval-dataset': { autocorrect: null },
  'lr-prompt-studio': { autocorrect: 'on' },
  'lr-data-grid': { autocorrect: null },
  'lr-input': { name: null, value: null },
  'lr-time-input': { value: new Date(0) },
  'lr-token-input': { value: 'a,b' },
  'lr-agent-workspace': { 'composer-autocorrect': 'off' },
} as const;
const { 'lr-agent-workspace': _alias, ...propertyWrites } = writes;
export const properties: Properties = propertyWrites;
export const react: Partial<LyraReactIntrinsicElements> = writes;
export const vue: VueProperties = writes;
export const svelte: Partial<LyraSvelteElements> = writes;

// @ts-expect-error A row key is a string or a number.
export const invalidKeys: Properties = { 'lr-table': { selectedRowKeys: new Set([false]) } };
// @ts-expect-error A schema is an object, a boolean or null.
export const invalidSchema: Properties = { 'lr-json-schema-viewer': { schema: 'deny' } };

declare const table: LyraComponentTypeMap['lr-table']['element'];
export const keys: readonly (string | number)[] = table.selectedRowKeys;
