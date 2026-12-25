import { unsafeStatic } from 'lit/static-html.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';

/** The controls the editor renders. `editor.ts` registers them. */
export const buttonTag = unsafeStatic(tag('button'));
export const dataGridTag = unsafeStatic(tag('data-grid'));
export const iconTag = unsafeStatic(tag('icon'));
export const tabGroupTag = unsafeStatic(tag('tab-group'));
export const tabTag = unsafeStatic(tag('tab'));
export const textareaTag = unsafeStatic(tag('textarea'));
export const tooltipTag = unsafeStatic(tag('tooltip'));
