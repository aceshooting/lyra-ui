export type { FormOwnerValue } from '../internal/direct-form-associated.js';
export * from './agent-tools/tool-param-form/tool-param-form.class.js';
export type {} from './lr-select.js';
export type {} from './lr-number-input.js';
import { LyraToolParamForm } from './agent-tools/tool-param-form/tool-param-form.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Schema-gated pickers and localized numeric controls register on first use.
defineLazyChildren('tool-param-form', {
  select: () => import('./lr-select.js'),
  'number-input': () => import('./lr-number-input.js'),
});
defineElement('tool-param-form', LyraToolParamForm);
