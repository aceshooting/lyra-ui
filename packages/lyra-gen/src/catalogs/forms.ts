import type { LyraGenComponent } from '../types.js';
import { liveFormComponents } from './live-base-roles.js';
import { appearance, boolean, choice, count, documentation, label, named, size, string, variant } from './shared.js';

export const formComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  form: { tag: 'form', properties: { ariaLabel: label }, children: true, events: ['submit'], accessibleName: { required: true, properties: ['ariaLabel'] }, description: 'A named form with native validation and submission.' },
  button: { tag: 'lr-button', properties: { accessibleLabel: label, disabled: boolean, loading: boolean, type: choice('button', 'submit', 'reset'), size, variant, appearance }, hostState: ['loading'], text: true, interactive: true, accessibleName: { required: true, properties: ['accessibleLabel'], text: true }, events: ['click'], load: () => import('@aceshooting/lyra-ui/components/lr-button.js'), documentation: documentation('lr-button') },
  input: { tag: 'lr-input', properties: { label, accessibleLabel: label, hint: string(512), errorText: string(512), value: string(), placeholder: string(256), type: { ...choice('text', 'search', 'email', 'number'), default: 'text' }, name: string(128), required: boolean, disabled: boolean, readonly: boolean, minlength: count(4096), maxlength: count(4096), size }, hostState: ['errorText'], interactive: true, accessibleName: named, bindings: { value: { event: 'lr-input', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-input.js'), documentation: documentation('lr-input') },
  textarea: { tag: 'lr-textarea', properties: { label, accessibleLabel: label, hint: string(512), errorText: string(512), value: string(), placeholder: string(256), name: string(128), required: boolean, disabled: boolean, readonly: boolean, maxlength: count(4096), rows: count(12, 1), resize: choice('none', 'vertical', 'auto'), size }, hostState: ['errorText'], interactive: true, accessibleName: named, bindings: { value: { event: 'lr-input', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-textarea.js'), documentation: documentation('lr-textarea') },
  select: liveFormComponents['select']!,
  option: liveFormComponents['option']!,
  checkbox: { tag: 'lr-checkbox', properties: { checked: boolean, disabled: boolean, required: boolean, name: string(128), value: string(256), hint: string(512), size }, text: true, interactive: true, accessibleName: { required: true, text: true }, bindings: { checked: { event: 'lr-change', property: 'checked' } }, load: () => import('@aceshooting/lyra-ui/components/lr-checkbox.js'), documentation: documentation('lr-checkbox') },
  switch: liveFormComponents['switch']!,
  slider: liveFormComponents['slider']!,
}))();
